import { podLogOf } from '@dltech/atlas-plugin-sdk/testing'

import { registeredHostViews } from '../registered-plugins'
import {
  EMPTY_CREW,
  EMPTY_MESSAGES,
  EMPTY_ANALYTICS,
  EMPTY_CLASSIFIER,
  EMPTY_SESSIONS,
  EMPTY_WORKTREES,
  type PluginPodContext,
  EMPTY_MCP_CONTROL,
  EMPTY_ARTIFACTS,
  EMPTY_ROUTINES,
  EMPTY_BACKLOG,
  EMPTY_SUBSCRIPTIONS,
  EMPTY_POD_RESOURCES,
  UNVERSIONED_SETTINGS,
} from '@dltech/atlas-plugin-sdk'
import { ECallStatus, type CallOp, type CallResult } from '@dltech/atlas-protocol'

export const podContextOf = (sessionId: string): PluginPodContext => ({
  sessionId,
  control: {
    settingsVersions: async () => UNVERSIONED_SETTINGS,
    artifacts: EMPTY_ARTIFACTS,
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
  },
  crew: EMPTY_CREW,
  messages: EMPTY_MESSAGES,
  classifier: EMPTY_CLASSIFIER,
  analytics: EMPTY_ANALYTICS,
  sessions: EMPTY_SESSIONS,
  worktrees: EMPTY_WORKTREES,
  resources: EMPTY_POD_RESOURCES,
  append: async () => undefined,
  notify: async () => undefined,
  ...podLogOf({ views: registeredHostViews, events: () => [] }),
  call: async (op: CallOp): Promise<CallResult> =>
    ({
      status: ECallStatus.Failed,
      op: op.op,
      error: { code: 'not-found', message: `this rig has no ${op.op}` },
    }) as CallResult,
  onDaemonEvent: () => () => undefined,
  live: () => undefined,
  log: () => undefined,
})
