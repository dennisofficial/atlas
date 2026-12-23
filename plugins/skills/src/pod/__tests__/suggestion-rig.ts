import { type Assembled, type ClassifierOutcome, type RecordEvent } from '@dltech/atlas-core'
import type { PluginPodContext, PodClassifier } from '@dltech/atlas-plugin-sdk'

import { skillsResource, type SkillsPodOptions } from '../resources'
import { skillsSuggestionHook } from '../suggestion-hook'
import { fakeCloud, fakeDaemon, skillDir } from './support'

const TREE = {
  '/repo': { kind: 'dir' as const },
  '/repo/.agents': { kind: 'dir' as const },
  '/repo/.agents/skills': { kind: 'dir' as const },
  '/repo/.agents/skills/clipper': { kind: 'dir' as const },
  '/repo/.agents/skills/clipper/SKILL.md': {
    kind: 'file' as const,
    text: skillDir('clipper', 'body').replace('description: ', 'description: demo clip '),
  },
}

export const OPTIONS: SkillsPodOptions = { cloud: () => fakeCloud({ entries: [] }) }

type Answer = (questions: readonly string[], signal: AbortSignal) => Promise<ClassifierOutcome>

export const fakeClassifier = (args: {
  on?: boolean
  answer: Answer
}): PodClassifier & { calls: number; purposes: unknown[] } => {
  const fake = {
    calls: 0,
    purposes: [] as unknown[],
    status: () =>
      args.on === false
        ? { on: false as const, reason: 'off' }
        : { on: true as const, model: 'm', provider: 'jev' },
    classify: async ({
      questions,
      signal,
      purpose,
    }: {
      questions: Record<string, unknown>
      signal: AbortSignal
      purpose?: unknown
    }) => {
      fake.calls += 1
      fake.purposes.push(purpose)
      return await args.answer(Object.keys(questions), signal)
    },
  }
  return fake
}

const SCORES: Record<string, number> = { 'fits:clipper': 0.88 }

export const confident: Answer = async (questions) => ({
  ok: true,
  model: 'm',
  answers: Object.fromEntries(questions.map((key) => [key, { noul: SCORES[key] ?? 0.1 }])),
})

export const EMPTY: Assembled = { system: [], messages: [] }

let seq = 0

export const stamped = (body: Record<string, unknown>): RecordEvent =>
  ({ id: `e${++seq}`, seq, ...body }) as unknown as RecordEvent

const SETTLED_MS = 5

export const settle = async (): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, SETTLED_MS))
}

export const session = async (args: {
  classifier: PodClassifier
  catalogue?: boolean
  options?: SkillsPodOptions
  extra?: readonly Record<string, unknown>[]
  hookCtx?: Partial<PluginPodContext>
}) => {
  const daemon = fakeDaemon(TREE)
  const ctx: PluginPodContext = {
    ...daemon.ctx,
    classifier: args.classifier,
    append: async (drafts) => {
      for (const draft of drafts) daemon.events.push(stamped(draft as Record<string, unknown>))
    },
  }
  if (args.catalogue !== false) {
    const resource = skillsResource(OPTIONS)
    const value = await resource.load({ ctx, directory: '/repo' })
    await ctx.append([
      { type: 'resource-loaded', resource: resource.name, fingerprint: 'f', value },
    ])
  }
  daemon.events.push(
    stamped({ type: 'user-said', text: 'make a demo clip of this PR', inboxId: 4 }),
  )
  for (const body of args.extra ?? []) daemon.events.push(stamped(body))
  const before = daemon.events.length
  const hook = skillsSuggestionHook({
    ctx: { ...ctx, ...args.hookCtx },
    options: args.options ?? OPTIONS,
  })
  const step = async (signal: AbortSignal) => {
    const assembled = await hook.run({ assembled: EMPTY, trace: [], signal })
    const text = assembled.messages
      .flatMap((entry) => (entry.message.role === 'user' ? entry.message.content : []))
      .flatMap((part) => (part.type === 'text' ? [part.text] : []))
      .join('\n')
    return { assembled, text }
  }
  return { daemon, step, appended: () => daemon.events.slice(before) }
}

export const rig = async (args: Parameters<typeof session>[0]) => {
  const opened = await session(args)
  const turn = new AbortController().signal
  await opened.step(turn)
  await settle()
  const second = await opened.step(turn)
  return { ...second, appended: opened.appended() }
}

export const never: Answer = async (_questions, signal) =>
  await new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
  })

export const gated = (): { answer: Answer; release(): void } => {
  let open: () => void = () => undefined
  const gate = new Promise<void>((resolve) => {
    open = resolve
  })
  return {
    answer: async (questions, signal) => {
      await gate
      return await confident(questions, signal)
    },
    release: () => open(),
  }
}

export const NOT_WAITED = Symbol('not waited')
