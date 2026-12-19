import { ScriptedModel, type ScriptedModelStep } from '@dltech/atlas-agent/testing'
import { ELane, type ModelPort } from '@dltech/atlas-core'
import { tool, type ToolSet } from 'ai'
import { z } from 'zod'

import { createAgent, type Agent } from '../index'
import { subAgentsPlugin, type SubAgentsPlugin } from '../sub-agents'

export const spawnCall = (callId: string, brief: string) => ({
  callId,
  name: 'agent_spawn',
  input: { brief },
})

export type ChildScript = { needle: string; steps: readonly ScriptedModelStep[] }

export type ChildModels = {
  model: ModelPort
  whenSeen: (needle: string) => Promise<void>
  seen: () => readonly string[]
}

export const routedChildModel = (routes: readonly ChildScript[]): ChildModels => {
  const ports = new Map<string, ScriptedModel>()
  const seen = new Set<string>()
  const waiters = new Map<string, (() => void)[]>()
  const announce = (needle: string): void => {
    seen.add(needle)
    for (const resolve of waiters.get(needle) ?? []) resolve()
    waiters.delete(needle)
  }
  const whenSeen = (needle: string): Promise<void> => {
    if (seen.has(needle)) return Promise.resolve()
    return new Promise<void>((resolve) => {
      const list = waiters.get(needle) ?? []
      list.push(resolve)
      waiters.set(needle, list)
    })
  }
  const model: ModelPort = {
    identity: { id: 'scripted', modelId: 'scripted-1' },
    traits: () => ({}),
    step: (args) => {
      const request = JSON.stringify(args.assembled)
      const route = routes.find((candidate) => request.includes(candidate.needle))
      if (route === undefined) throw new Error(`no child script matches the request: ${request}`)
      const existing = ports.get(route.needle)
      const port = existing ?? new ScriptedModel(route.steps)
      ports.set(route.needle, port)
      announce(route.needle)
      return port.step(args)
    },
  }
  return { model, whenSeen, seen: () => [...seen] }
}

export const gateOf = () => {
  const started: string[] = []
  const finished: string[] = []
  const aborted: string[] = []
  const pending = new Map<string, () => void>()
  const opened = Promise.withResolvers<void>()
  let expected = 1
  const latch = tool({
    description: 'wait until the test releases this call',
    inputSchema: z.object({ name: z.string() }),
    execute: async ({ name }, { abortSignal }) => {
      started.push(name)
      if (started.length >= expected) opened.resolve()
      const signal = abortSignal ?? new AbortController().signal
      await new Promise<void>((resolve, reject) => {
        const handleAbort = (): void => {
          aborted.push(name)
          reject(new Error('the latch was interrupted'))
        }
        if (signal.aborted) {
          handleAbort()
          return
        }
        signal.addEventListener('abort', handleAbort, { once: true })
        pending.set(name, () => {
          signal.removeEventListener('abort', handleAbort)
          resolve()
        })
      })
      finished.push(name)
      return `released ${name}`
    },
  })
  return {
    tool: latch,
    started,
    finished,
    aborted,
    opened: opened.promise,
    expect: (count: number): void => {
      expected = count
    },
    release: (name: string): void => {
      const resolve = pending.get(name)
      pending.delete(name)
      resolve?.()
    },
    waiting: (): readonly string[] => [...pending.keys()],
  }
}

export type Gate = ReturnType<typeof gateOf>

export const turnWatcherOf = (agent: Agent) => {
  let count = 0
  const waiters: { at: number; resolve: () => void }[] = []
  agent.on('turn-end', () => {
    count += 1
    for (const waiter of [...waiters]) {
      if (count < waiter.at) continue
      waiters.splice(waiters.indexOf(waiter), 1)
      waiter.resolve()
    }
  })
  const next = (at: number): Promise<void> => {
    if (count >= at) return Promise.resolve()
    return new Promise<void>((resolve) => {
      waiters.push({ at, resolve })
    })
  }
  return { count: () => count, next }
}

export const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20))

export const until = async (predicate: () => boolean | Promise<boolean>): Promise<void> => {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (await predicate()) return
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  throw new Error('the condition was never met')
}

export const toolResultsOf = async (
  agent: Agent,
  name: string,
): Promise<readonly { output: unknown; error?: { message: string } | undefined }[]> => {
  const rows = await agent.history()
  return rows.flatMap((event) =>
    event.type === 'tool-result' && event.name === name
      ? [{ output: event.output, error: event.error }]
      : [],
  )
}

export const noticeTextsOf = async (agent: Agent): Promise<readonly string[]> => {
  const rows = await agent.history()
  return rows.flatMap((event) =>
    event.type === 'user-said' && event.lane === ELane.Notice ? [event.text] : [],
  )
}

export const userTextsOf = (model: ScriptedModel, index: number): readonly string[] =>
  (model.requests[index]?.assembled.messages ?? []).flatMap((entry) =>
    entry.message.role === 'user'
      ? entry.message.content.flatMap((part) => (part.type === 'text' ? [part.text] : []))
      : [],
  )

export const anyText = (texts: readonly string[], needle: string): boolean =>
  texts.some((text) => text.includes(needle))

export const gatedSteps = (name: string, answer: string): readonly ScriptedModelStep[] => [
  { calls: [{ callId: `gate-${name}`, name: 'gate', input: { name } }] },
  { text: answer },
]

export const parentGateOf = () => {
  const arrived = Promise.withResolvers<void>()
  const released = Promise.withResolvers<void>()
  const latch = tool({
    description: 'hold the parent turn open',
    inputSchema: z.object({}).strict(),
    execute: async () => {
      arrived.resolve()
      await released.promise
      return 'released'
    },
  })
  return { tool: latch, arrived: arrived.promise, release: () => released.resolve() }
}

export const agentWith = (args: {
  parentSteps: readonly ScriptedModelStep[]
  plugins: readonly SubAgentsPlugin[]
  tools?: ToolSet | undefined
}) => {
  const model = new ScriptedModel(args.parentSteps)
  const agent = createAgent({
    model,
    plugins: args.plugins,
    analytics: false,
    ...(args.tools === undefined ? {} : { tools: args.tools }),
  })
  return { agent, model }
}

export const stepHookModel = (args: {
  steps: readonly ScriptedModelStep[]
  onBeforeStep: (index: number) => Promise<void> | void
}) => {
  const inner = new ScriptedModel(args.steps)
  const model: ModelPort = {
    identity: inner.identity,
    traits: () => inner.traits(),
    step: async (stepArgs) => {
      await args.onBeforeStep(inner.requests.length)
      return inner.step(stepArgs)
    },
  }
  return { model, inner }
}

export const yieldTicks = async (count: number): Promise<void> => {
  for (let tick = 0; tick < count; tick += 1) await Promise.resolve()
}

export const gatedAgents = (args: {
  parentSteps: readonly ScriptedModelStep[]
  gate: Gate
  children: readonly { needle: string; answer: string }[]
}) => {
  const children = routedChildModel(
    args.children.map((child) => ({
      needle: child.needle,
      steps: gatedSteps(child.needle, child.answer),
    })),
  )
  const plugin = subAgentsPlugin({ model: children.model, tools: { gate: args.gate.tool } })
  return {
    ...agentWith({ parentSteps: args.parentSteps, plugins: [plugin] }),
    plugin,
    children,
  }
}
