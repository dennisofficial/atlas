import { toThreadId } from '@dltech/atlas-core'
import {
  EMPTY_CREW,
  EMPTY_MESSAGES,
  EMPTY_ANALYTICS,
  EMPTY_CLASSIFIER,
  EMPTY_POD_RESOURCES,
  EMPTY_SESSIONS,
  EMPTY_WORKTREES,
  hostViewsOf,
  type PluginPodContext,
  type PodMcpControl,
} from '@dltech/atlas-plugin-sdk'
import { podControlStub, podLogOf } from '@dltech/atlas-plugin-sdk/testing'

import { mcpCoreSlots } from '../../core'
import { mcpToolsResource } from '../resources'
import { McpSignInBook } from '../sign-in-book'

import type { fakeDaemon } from './support'

export const MCP_VIEWS = hostViewsOf({
  hostViews: mcpCoreSlots.hostViews,
  resources: [
    mcpToolsResource({
      config: { read: async () => ({ rows: [], rejections: [] }) },
      connectTimeoutMs: 0,
      signIns: new McpSignInBook(),
    }),
  ],
})

export const rig = (
  daemon: ReturnType<typeof fakeDaemon>,
  over: { mcp?: PodMcpControl } = {},
): PluginPodContext => ({
  sessionId: 's1',
  workspaceDirectory: '/repo',
  control: over.mcp === undefined ? podControlStub : { ...podControlStub, mcp: over.mcp },
  resources: EMPTY_POD_RESOURCES,
  crew: EMPTY_CREW,
  messages: EMPTY_MESSAGES,
  classifier: EMPTY_CLASSIFIER,
  analytics: EMPTY_ANALYTICS,
  sessions: EMPTY_SESSIONS,
  worktrees: EMPTY_WORKTREES,
  append: async () => undefined,
  notify: async () => undefined,
  ...podLogOf({ views: MCP_VIEWS, events: () => [] }),
  call: (op, options) => daemon.call(op, options),
  live: () => undefined,
  onDaemonEvent: daemon.onDaemonEvent,
  daemonCapabilities: daemon.capabilities,
  log: () => undefined,
})

export const invocation = (input: unknown) => ({
  input,
  signal: new AbortController().signal,
  idempotencyKey: 'k',
  projectDirectory: '/repo',
  threadId: toThreadId('t1'),
})
