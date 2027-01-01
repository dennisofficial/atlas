import { hostViewsOf } from '@dltech/atlas-plugin-sdk'
import { podLogOf } from '@dltech/atlas-plugin-sdk/testing'

import { ESessionStatus, toThreadId, type PromptContext } from '@dltech/atlas-core'
import { ECallFailure, ECallStatus } from '@dltech/atlas-protocol'
import {
  EMPTY_MESSAGES,
  type PluginPodContext,
  type PodMessages,
  type PodSessions,
  type SessionBrief,
  type SessionProject,
  EMPTY_CREW,
  EMPTY_ANALYTICS,
  EMPTY_CLASSIFIER,
  EMPTY_MCP_CONTROL,
  EMPTY_ROUTINES,
  EMPTY_BACKLOG,
  EMPTY_ARTIFACTS,
  EMPTY_SUBSCRIPTIONS,
  EMPTY_WORKTREES,
  EMPTY_POD_RESOURCES,
  UNVERSIONED_SETTINGS,
} from '@dltech/atlas-plugin-sdk'

import { sessionsPod } from '..'

export type Call = { method: string; args: unknown }

export const CONTEXT_DIRECTORY = '/atlas/home/sessions/s1/context'

export const promptCtx: PromptContext = {
  groups: [],
  provider: { id: 'anthropic', modelId: 'claude-sonnet-4-5' },
  projectDirectory: '/work',
}

export const ATLAS = { projectId: 'proj-1', name: 'atlas' }

export const briefOf = (overrides: Partial<SessionBrief> = {}): SessionBrief => ({
  sessionId: 'p1',
  title: 'one',
  project: ATLAS,
  spawnedBy: 's1',
  nested: true,
  archivedAt: null,
  current: false,
  status: { state: ESessionStatus.Idle },
  ...overrides,
})

export const fakeSessions = (
  args: {
    briefs?: readonly SessionBrief[] | undefined
    project?: SessionProject | null | undefined
    projects?: readonly SessionProject[] | undefined
    teammateBriefs?: readonly SessionBrief[] | undefined
  } = {},
) => {
  const calls: Call[] = []
  const port: PodSessions = {
    spawn: async (spawnArgs) => {
      calls.push({ method: 'spawn', args: spawnArgs })
      return { sessionId: 'p1', mainThreadId: 't1' }
    },
    list: async (listArgs) => {
      calls.push({ method: 'list', args: listArgs })
      return {
        project: args.project === undefined ? ATLAS : args.project,
        projects: args.projects ?? [],
        sessions: args.briefs ?? [],
      }
    },
    archive: async (archiveArgs) => {
      calls.push({ method: 'archive', args: archiveArgs })
      return { archived: true, already: false, title: null }
    },
    rename: async (renameArgs) => {
      calls.push({ method: 'rename', args: renameArgs })
    },
    teammates: async () => {
      calls.push({ method: 'teammates', args: {} })
      return args.teammateBriefs ?? []
    },
  }
  return { port, calls }
}

export const rig = (
  sessions: PodSessions,
  messages: PodMessages = EMPTY_MESSAGES,
  files: Readonly<Record<string, string>> | undefined = undefined,
) => {
  const ctx: PluginPodContext = {
    sessionId: 's1',
    sessions,
    resources: EMPTY_POD_RESOURCES,
    crew: EMPTY_CREW,
    messages,
    classifier: EMPTY_CLASSIFIER,
    analytics: EMPTY_ANALYTICS,
    worktrees: EMPTY_WORKTREES,
    notify: async () => undefined,
    control: {
      settingsVersions: async () => UNVERSIONED_SETTINGS,
      exposePort: async () => {
        throw new Error('this rig exposes no port')
      },
      mcp: EMPTY_MCP_CONTROL,
      gateway: { apiKey: async () => undefined, imageModel: async () => undefined },
      routines: EMPTY_ROUTINES,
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
    ...podLogOf({ views: hostViewsOf({ hostViews: [], resources: [] }), events: () => [] }),
    env: async () => ({ ATLAS_CONTEXT_DIR: CONTEXT_DIRECTORY }),
    call: async (op) => {
      const path = 'path' in op ? op.path : ''
      const text = files?.[path]
      if (text !== undefined && op.op === 'stat') {
        return {
          status: ECallStatus.Ok,
          op: 'stat',
          value: { size: text.length, mode: 0o644, mtimeMs: 0, isFile: true, isDirectory: false },
        }
      }
      if (text !== undefined && op.op === 'readBytes') {
        return { status: ECallStatus.Ok, op: 'readBytes', value: btoa(text) }
      }
      if (text !== undefined && op.op === 'readFile') {
        return { status: ECallStatus.Ok, op: 'readFile', value: text }
      }
      return {
        status: ECallStatus.Failed,
        op: op.op,
        error: {
          code: ECallFailure.NotFound,
          message: `no file at ${path}`,
        },
      }
    },
    live: () => undefined,
    onDaemonEvent: () => () => undefined,
    log: () => undefined,
  }
  return { ctx }
}

export const invoke = async (args: { ctx: PluginPodContext; name: string; input: unknown }) => {
  const tool = sessionsPod.tools?.(args.ctx).find((candidate) => candidate.name === args.name)
  if (tool === undefined) throw new Error(`no tool ${args.name}`)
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
