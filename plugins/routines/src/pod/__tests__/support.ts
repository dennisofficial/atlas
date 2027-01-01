import { hostViewsOf } from '@dltech/atlas-plugin-sdk'
import { podLogOf } from '@dltech/atlas-plugin-sdk/testing'
import { EPublisher, toThreadId } from '@dltech/atlas-core'
import {
  EMPTY_CREW,
  EMPTY_ANALYTICS,
  EMPTY_CLASSIFIER,
  EMPTY_MCP_CONTROL,
  EMPTY_SESSIONS,
  EMPTY_ARTIFACTS,
  EMPTY_BACKLOG,
  EMPTY_SUBSCRIPTIONS,
  EMPTY_WORKTREES,
  type PluginPodContext,
  type PodRoutines,
  EMPTY_POD_RESOURCES,
  UNVERSIONED_SETTINGS,
  EMPTY_MESSAGES,
  EMPTY_ROUTINE_KPIS,
  EMPTY_FACTORY,
} from '@dltech/atlas-plugin-sdk'
import type { Routine } from '@dltech/atlas-protocol'

import { routinesPod } from '..'

export const routineRow = (patch: Partial<Routine> = {}): Routine => ({
  routineId: 'r1',
  projectId: 'p1',
  name: 'standup',
  prompt: 'post the standup',
  cron: '0 9 * * 1-5',
  timezone: 'Europe/London',
  once: false,
  publisher: EPublisher.Operator,
  enabled: true,
  model: null,
  effort: null,
  fast: null,
  nextRunAt: '2026-11-20T09:00:00.000Z',
  lastRunAt: null,
  lastSessionId: null,
  createdAt: '2026-11-19T10:00:00.000Z',
  updatedAt: '2026-11-19T10:00:00.000Z',
  ...patch,
})

export const REFUSAL = 'this session has no Atlas Cloud project, and routines belong to a project'

export const FOLDER_ACCESS = {
  endpoint: 'https://r2.test',
  region: 'auto',
  bucket: 'files',
  prefix: 'routine-folders/r1/',
  accessKeyId: 'parent-key',
  secretAccessKey: 'derived-secret',
  sessionToken: 'session-token',
}

export const fakeRoutines = (
  args: { routines?: readonly Routine[]; refusal?: string; ownRoutineId?: string } = {},
): { port: PodRoutines; rows: Map<string, Routine>; calls: string[] } => {
  const rows = new Map((args.routines ?? [routineRow()]).map((row) => [row.routineId, row]))
  const calls: string[] = []
  const refuse = () => {
    if (args.refusal !== undefined) throw new Error(args.refusal)
  }
  const port: PodRoutines = {
    list: async () => {
      calls.push('list')
      refuse()
      return [...rows.values()]
    },
    get: async ({ routineId }) => {
      calls.push(`get:${routineId}`)
      refuse()
      const row = rows.get(routineId)
      if (row === undefined) throw new Error(`routine not found: ${routineId}`)
      return row
    },
    create: async (input) => {
      calls.push('create')
      refuse()
      const row: Routine = {
        ...routineRow({ routineId: 'created' }),
        name: input.name,
        prompt: input.prompt,
        cron: input.cron,
        timezone: input.timezone,
        once: input.once ?? false,
        publisher: input.publisher ?? EPublisher.Operator,
        enabled: input.enabled ?? true,
        model: input.model ?? null,
        effort: input.effort ?? null,
        fast: input.fast ?? null,
      }
      rows.set(row.routineId, row)
      return row
    },
    update: async (input) => {
      calls.push(`update:${input.routineId}`)
      refuse()
      const kept = rows.get(input.routineId)
      if (kept === undefined) throw new Error(`routine not found: ${input.routineId}`)
      const row = { ...kept, ...input } as Routine
      rows.set(row.routineId, row)
      return row
    },
    remove: async ({ routineId }) => {
      calls.push(`remove:${routineId}`)
      refuse()
      return { removed: rows.delete(routineId) }
    },
    run: async ({ routineId }) => {
      calls.push(`run:${routineId}`)
      refuse()
      if (!rows.has(routineId)) throw new Error(`routine not found: ${routineId}`)
      return { sessionId: 'session-1' }
    },
    folder: async ({ routineId }) => {
      calls.push(`folder:${routineId}`)
      refuse()
      if (!rows.has(routineId)) throw new Error(`routine not found: ${routineId}`)
      if (routineId === args.ownRoutineId) return { own: true }
      return { own: false, access: FOLDER_ACCESS }
    },
    kpis: EMPTY_ROUTINE_KPIS,
    factory: EMPTY_FACTORY,
  }
  return { port, rows, calls }
}

export const rig = (routines: PodRoutines = fakeRoutines().port) => {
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
      routines,
      backlog: EMPTY_BACKLOG,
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

export const invoke = async (args: { ctx: PluginPodContext; input: unknown }) => {
  const tool = routinesPod.tools?.(args.ctx).find((candidate) => candidate.name === 'routine')
  if (tool === undefined) throw new Error('no routine tool')
  return tool.invoke({
    input: args.input,
    signal: new AbortController().signal,
    idempotencyKey: 'k',
    projectDirectory: '/work',
    threadId: toThreadId('t1'),
  })
}

export const textOf = (outcome: Awaited<ReturnType<typeof invoke>>): string =>
  outcome.ok ? outcome.modelText : outcome.reason
