import { EBacklogState, EBacklogActor, EBacklogEntryKind, toThreadId } from '@dltech/atlas-core'
import {
  EMPTY_ANALYTICS,
  EMPTY_ARTIFACTS,
  EMPTY_CLASSIFIER,
  EMPTY_CREW,
  EMPTY_MCP_CONTROL,
  EMPTY_MESSAGES,
  EMPTY_POD_RESOURCES,
  EMPTY_ROUTINES,
  EMPTY_SESSIONS,
  EMPTY_SUBSCRIPTIONS,
  EMPTY_WORKTREES,
  hostViewsOf,
  type PluginPodContext,
  type PodBacklog,
  type PodBacklogScope,
  UNVERSIONED_SETTINGS,
} from '@dltech/atlas-plugin-sdk'
import { podLogOf } from '@dltech/atlas-plugin-sdk/testing'
import type { BacklogEntryView, BacklogItemView, BacklogOutcome } from '@dltech/atlas-protocol'

import { backlogPod } from '..'

const AT = '2027-01-01T09:00:00.000Z'

export const itemRow = (patch: Partial<BacklogItemView> = {}): BacklogItemView => ({
  projectId: 'p1',
  number: 12,
  title: 'Retry loses the queue',
  routineId: null,
  problem: 'A retry drops the queued message.',
  evidence: 'packages/host/src/holder/queue.ts:40',
  report: '',
  position: 1,
  state: EBacklogState.Found,
  reason: null,
  basis: null,
  sessionId: null,
  claimedAt: null,
  foundBySessionId: null,
  lastSessionId: null,
  area: [],
  pullRequest: null,
  decision: null,
  createdAt: AT,
  updatedAt: AT,
  closedAt: null,
  routineName: null,
  holderTitle: null,
  sessions: { found: null, asked: null, worked: null },
  ...patch,
})

export const entryRow = (patch: Partial<BacklogEntryView> = {}): BacklogEntryView => ({
  kind: EBacklogEntryKind.Added,
  actor: EBacklogActor.Operator,
  sessionId: null,
  sessionTitle: null,
  note: null,
  at: AT,
  ...patch,
})

export const fakeBacklog = (
  args: {
    item?: BacklogItemView
    items?: readonly BacklogItemView[]
    entries?: readonly BacklogEntryView[]
    scope?: PodBacklogScope | null
    outcome?: BacklogOutcome
    failure?: string
  } = {},
): { port: PodBacklog; calls: { action: string; input: unknown }[] } => {
  const item = args.item ?? itemRow()
  const calls: { action: string; input: unknown }[] = []
  const record = (action: string, input: unknown) => {
    calls.push({ action, input })
    if (args.failure !== undefined) throw new Error(args.failure)
  }
  const changed = async (action: string, input: unknown): Promise<BacklogOutcome> => {
    record(action, input)
    return args.outcome ?? { ok: true, item }
  }
  const port: PodBacklog = {
    list: async (input) => {
      record('list', input)
      const items = args.items ?? [item]
      return { items: [...items], total: items.length, scope: args.scope ?? null }
    },
    read: async (input) => {
      record('read', input)
      return { item, entries: [...(args.entries ?? [entryRow()])] }
    },
    add: async (input) => {
      record('add', input)
      return item
    },
    update: async (input) => changed('update', input),
    claim: async (input) => changed('claim', input),
    release: async (input) => changed('release', input),
    ask: async (input) => changed('ask', input),
  }
  return { port, calls }
}

export const rig = (backlog: PodBacklog = fakeBacklog().port) => {
  const ctx: PluginPodContext = {
    sessionId: 's1',
    resources: EMPTY_POD_RESOURCES,
    crew: EMPTY_CREW,
    messages: EMPTY_MESSAGES,
    classifier: EMPTY_CLASSIFIER,
    analytics: EMPTY_ANALYTICS,
    sessions: EMPTY_SESSIONS,
    worktrees: EMPTY_WORKTREES,
    control: {
      mcp: EMPTY_MCP_CONTROL,
      gateway: { apiKey: async () => undefined, imageModel: async () => undefined },
      settingsVersions: async () => UNVERSIONED_SETTINGS,
      exposePort: async () => {
        throw new Error('this rig exposes no port')
      },
      routines: EMPTY_ROUTINES,
      backlog,
      subscriptions: EMPTY_SUBSCRIPTIONS,
      artifacts: EMPTY_ARTIFACTS,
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
    },
    append: async () => undefined,
    notify: async () => undefined,
    ...podLogOf({ views: hostViewsOf({ hostViews: [], resources: [] }), events: () => [] }),
    call: async () => {
      throw new Error('this rig calls no daemon')
    },
    live: () => undefined,
    onDaemonEvent: () => () => undefined,
    log: () => undefined,
  }
  return { ctx }
}

export const toolOf = (ctx: PluginPodContext) => {
  const tool = backlogPod.tools?.(ctx).find((candidate) => candidate.name === 'backlog')
  if (tool === undefined) throw new Error('no backlog tool')
  return tool
}

export const invoke = async (args: { ctx: PluginPodContext; input: unknown }) =>
  toolOf(args.ctx).invoke({
    input: args.input,
    signal: new AbortController().signal,
    idempotencyKey: 'k',
    projectDirectory: '/work',
    threadId: toThreadId('t1'),
  })

export const textOf = (outcome: Awaited<ReturnType<typeof invoke>>): string =>
  outcome.ok ? outcome.modelText : outcome.reason
