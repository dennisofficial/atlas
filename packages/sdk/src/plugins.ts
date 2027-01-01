import {
  type EventBody,
  type HookRegistrations,
  type PromptFragment,
  type RunId,
  type ThreadId,
  type ToolDefinition,
} from '@dltech/atlas-core'
import {
  EMPTY_ANALYTICS,
  EMPTY_ARTIFACTS,
  EMPTY_CLASSIFIER,
  EMPTY_CREW,
  EMPTY_GATEWAY,
  EMPTY_MCP_CONTROL,
  EMPTY_MESSAGES,
  EMPTY_POD_RESOURCES,
  EMPTY_ROUTINES,
  EMPTY_BACKLOG,
  EMPTY_SESSIONS,
  EMPTY_SUBSCRIPTIONS,
  EMPTY_WORKTREES,
  composePod,
  eventSchemaOf,
  type ComposedPod,
  type Plugin,
  type PluginPodContext,
  type PodControl,
  type PodMemory,
} from '@dltech/atlas-plugin-sdk'

import { SdkUnsupportedError } from './errors'
import type { SdkIntake } from './intake'
import { recordLogOf } from './record-log'
import type { SdkRecord } from './store-record'
import type { SendInput } from './types'

export const BUILTIN_PLUGIN_NAMES: ReadonlySet<string> = new Set([
  'web',
  'coding-agent',
  'instructions',
  'skills',
  'sub-agents',
  'mcp',
  'subscriptions',
])

export type SdkPodContext = PluginPodContext & {
  deliver?: (input: SendInput) => Promise<unknown>
  deliverIntoRunning?: (input: SendInput) => Promise<boolean>
  busy?: () => boolean
}

const unsupported =
  (member: string): (() => never) =>
  () => {
    throw new SdkUnsupportedError(member)
  }

const unsupportedMemory: PodMemory = {
  list: unsupported('control.memory'),
  read: unsupported('control.memory'),
  write: unsupported('control.memory'),
  edit: unsupported('control.memory'),
  delete: unsupported('control.memory'),
}

const control: PodControl = {
  exposePort: unsupported('control.exposePort'),
  settingsVersions: unsupported('control.settingsVersions'),
  memory: unsupportedMemory,
  gateway: EMPTY_GATEWAY,
  mcp: EMPTY_MCP_CONTROL,
  routines: EMPTY_ROUTINES,
  backlog: EMPTY_BACKLOG,
  subscriptions: EMPTY_SUBSCRIPTIONS,
  artifacts: EMPTY_ARTIFACTS,
} as PodControl

export type PluginComposition = {
  composed: ComposedPod
  context: PluginPodContext
  hooksArgs: HookRegistrations
  tools: readonly ToolDefinition[]
  prompts: readonly PromptFragment[]
}

export const buildPlugins = (args: {
  plugins: readonly Plugin[]
  sessionId: string
  workspaceDirectory: string
  record: SdkRecord
  intake: SdkIntake
  threadId: ThreadId
  newRunId: () => RunId
  deliver: (input: SendInput) => Promise<unknown>
  deliverIntoRunning: (input: SendInput) => Promise<boolean>
  busy: () => boolean
}): PluginComposition => {
  const composed = composePod(args.plugins.map((plugin) => plugin.pod))
  const { record, intake, threadId } = args
  const eventSchema = eventSchemaOf(args.plugins)
  const context = {
    sessionId: args.sessionId,
    deliver: args.deliver,
    deliverIntoRunning: args.deliverIntoRunning,
    busy: args.busy,
    workspaceDirectory: args.workspaceDirectory,
    control,
    crew: EMPTY_CREW,
    messages: EMPTY_MESSAGES,
    classifier: EMPTY_CLASSIFIER,
    analytics: EMPTY_ANALYTICS,
    sessions: EMPTY_SESSIONS,
    worktrees: EMPTY_WORKTREES,
    resources: EMPTY_POD_RESOURCES,
    append: async (drafts: Parameters<PluginPodContext['append']>[0]) => {
      await record.appendBodies({ threadId, runId: args.newRunId(), drafts })
    },
    notify: async (event: EventBody) => {
      await intake.enqueue({ drafts: [event] })
    },
    view: unsupported('view'),
    history: async () => recordLogOf({ schema: eventSchema, events: await record.rows(threadId) }),
    events: () => recordLogOf({ schema: eventSchema, events: record.rawRowsOf(threadId) }),
    call: unsupported('call'),
    live: () => undefined,
    onDaemonEvent: unsupported('onDaemonEvent'),
    log: () => undefined,
  } as SdkPodContext
  return {
    composed,
    context,
    hooksArgs: composed.hooks(context),
    tools: composed.tools(context),
    prompts: composed.prompts,
  }
}
