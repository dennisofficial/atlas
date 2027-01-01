import {
  EPinnedSlot,
  EToolEffect,
  toCallId,
  toThreadId,
  type EventDraft,
  type ToolOutcome,
  type RecordEvent,
} from '@dltech/atlas-core'
import {
  EMPTY_CREW,
  EMPTY_ANALYTICS,
  EMPTY_CLASSIFIER,
  EMPTY_MCP_CONTROL,
  EMPTY_ROUTINES,
  EMPTY_BACKLOG,
  EMPTY_SESSIONS,
  EMPTY_ARTIFACTS,
  EMPTY_SUBSCRIPTIONS,
  EMPTY_WORKTREES,
  hostViewsOf,
  type PluginPodContext,
  EMPTY_POD_RESOURCES,
  UNVERSIONED_SETTINGS,
  EMPTY_MESSAGES,
} from '@dltech/atlas-plugin-sdk'
import { podLogOf } from '@dltech/atlas-plugin-sdk/testing'
import {
  ECallStatus,
  type CallOp,
  type CallResult,
  type DaemonEventFrame,
} from '@dltech/atlas-protocol'

import { instructionsCoreSlots } from '../../core'
import { instructionsPodOf, type InstructionsPodOptions } from '..'

const VIEWS = hostViewsOf({ hostViews: instructionsCoreSlots.hostViews, resources: [] })

export type FakeNode = { kind: 'file'; text: string; size?: number | undefined } | { kind: 'dir' }

const ok = (op: string, value: unknown): CallResult =>
  ({ status: ECallStatus.Ok, op, value }) as CallResult

const failed = (op: string, message: string): CallResult =>
  ({ status: ECallStatus.Failed, op, error: { code: 'not-found', message } }) as CallResult

export const THREAD = toThreadId('t1')

const TOOL_OK: ToolOutcome = { ok: true, output: null, modelText: '' }

export const fakeDaemon = (nodes: Record<string, FakeNode>) => {
  const calls: CallOp[] = []
  const events: RecordEvent[] = []

  const call = async (op: CallOp): Promise<CallResult> => {
    calls.push(op)
    if (op.op === 'stat') {
      const node = nodes[op.path]
      if (node === undefined) return failed(op.op, `no such file: ${op.path}`)
      return ok(op.op, {
        size: node.kind === 'file' ? (node.size ?? node.text.length) : 0,
        mode: 0o644,
        mtimeMs: 0,
        isFile: node.kind === 'file',
        isDirectory: node.kind === 'dir',
      })
    }
    if (op.op === 'glob') {
      const prefix = op.cwd.endsWith('/') ? op.cwd : `${op.cwd}/`
      const found = Object.keys(nodes)
        .filter((path) => path.startsWith(prefix))
        .map((path) => path.slice(prefix.length))
        .filter((path) => path === 'AGENTS.md' || path.endsWith('/AGENTS.md'))
      return ok(op.op, found.sort())
    }
    if (op.op === 'readFile') {
      const node = nodes[op.path]
      if (node === undefined || node.kind !== 'file')
        return failed(op.op, `no such file: ${op.path}`)
      return ok(op.op, node.text)
    }
    return failed(op.op, 'not a files op')
  }

  const ctx: PluginPodContext = {
    sessionId: 's1',
    control: {
      settingsVersions: async () => UNVERSIONED_SETTINGS,
      exposePort: async () => {
        throw new Error('this rig exposes no port')
      },
      memory: {
        list: async () => ({ project: null, group: null, memories: [] }),
        read: async () => null,
        write: async () => {
          throw new Error('this rig writes no memory')
        },
        edit: async () => {
          throw new Error('this rig edits no memory')
        },
        delete: async () => false,
      },
      mcp: EMPTY_MCP_CONTROL,
      gateway: { apiKey: async () => undefined, imageModel: async () => undefined },
      routines: EMPTY_ROUTINES,
      backlog: EMPTY_BACKLOG,
      subscriptions: EMPTY_SUBSCRIPTIONS,
      artifacts: EMPTY_ARTIFACTS,
    },
    resources: EMPTY_POD_RESOURCES,
    crew: EMPTY_CREW,
    messages: EMPTY_MESSAGES,
    classifier: EMPTY_CLASSIFIER,
    analytics: EMPTY_ANALYTICS,
    sessions: EMPTY_SESSIONS,
    worktrees: EMPTY_WORKTREES,
    append: async (drafts) => {
      for (const draft of drafts) events.push(draft as unknown as RecordEvent)
    },
    notify: async () => undefined,
    ...podLogOf({ views: VIEWS, events: () => events }),
    call,
    onDaemonEvent: (_listener: (frame: DaemonEventFrame) => void) => () => undefined,
    live: () => undefined,
    log: () => undefined,
  }

  return { ctx, calls, nodes, events }
}

type FakeDaemon = ReturnType<typeof fakeDaemon>

const hooksOf = (args: { ctx: PluginPodContext; options: InstructionsPodOptions }) =>
  instructionsPodOf(args.options).hooks?.(args.ctx)

export const refresh = async (args: {
  ctx: PluginPodContext
  options: InstructionsPodOptions
  projectDirectory: string
}): Promise<void> => {
  for (const resource of instructionsPodOf(args.options).resources ?? []) {
    const value = await resource.load({ ctx: args.ctx, directory: args.projectDirectory })
    await args.ctx.append([
      { type: 'resource-loaded', resource: resource.name, fingerprint: 'rig', value },
    ])
  }
}

const shownDescentOf = (events: readonly RecordEvent[]): ReadonlyMap<string, string> => {
  const shown = new Map<string, string>()
  for (const event of events) {
    if (event.type !== 'context-loaded' || event.slot !== EPinnedSlot.Instructions) continue
    shown.delete(event.key)
    shown.set(event.key, event.content)
  }
  return shown
}

export const startTurn = async (args: {
  ctx: PluginPodContext
  options: InstructionsPodOptions
  projectDirectory: string
}): Promise<void> => {
  await refresh(args)
  const drafts: EventDraft[] = []
  for (const hook of hooksOf(args)?.beforeTurn ?? []) {
    const outcome = await hook.run({ threadId: THREAD, projectDirectory: args.projectDirectory })
    drafts.push(...(outcome.drafts ?? []))
  }
  const shown = shownDescentOf(args.ctx.events())
  await args.ctx.append(
    drafts.filter(
      (draft) => draft.type !== 'context-loaded' || shown.get(draft.key) !== draft.content,
    ),
  )
}

export const step = async (args: {
  ctx: PluginPodContext
  options: InstructionsPodOptions
}): Promise<readonly string[]> =>
  [...shownDescentOf(args.ctx.events()).values()].filter((content) => content !== '')

export const turn = async (args: {
  ctx: PluginPodContext
  options: InstructionsPodOptions
  projectDirectory: string
}): Promise<readonly string[]> => {
  await startTurn(args)
  return await step(args)
}

export const touch = async (args: {
  daemon: FakeDaemon
  name: string
  input: unknown
  options?: InstructionsPodOptions | undefined
}): Promise<readonly EventDraft[]> => {
  await args.daemon.ctx.append([
    {
      type: 'tool-called',
      callId: toCallId('c1'),
      name: args.name,
      input: args.input,
      ordinal: 0,
    },
  ])
  const hooks = hooksOf({ ctx: args.daemon.ctx, options: args.options ?? personal(null) })
  const drafts: EventDraft[] = []
  for (const hook of hooks?.afterTool ?? []) {
    const outcome = await hook.run({
      call: {
        callId: toCallId('c1'),
        name: args.name,
        input: args.input,
        effect: EToolEffect.Read,
        threadId: THREAD,
      },
      result: TOOL_OK,
      projectDirectory: '/repo',
      signal: new AbortController().signal,
    })
    drafts.push(...(outcome.drafts ?? []))
  }
  if (drafts.length > 0) await args.daemon.ctx.append(drafts)
  return drafts
}

export const nestedKeysOf = (drafts: readonly EventDraft[]): readonly string[] =>
  drafts.flatMap((draft) => (draft.type === 'context-loaded' ? [draft.key] : []))

export const personal = (
  text: string | null,
  group: string | null = null,
  project: string | null = null,
): InstructionsPodOptions => ({
  personal: async () => text,
  group: async () => group,
  project: async () => project,
})

export const file = (text: string, size?: number): FakeNode => ({ kind: 'file', text, size })

export const readFiles = (calls: readonly CallOp[]): readonly string[] =>
  calls.flatMap((call) => (call.op === 'readFile' ? [call.path] : []))
