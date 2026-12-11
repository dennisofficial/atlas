import {
  eventBodySchema,
  chainHash,
  GENESIS_HASH,
  type Event,
  type EventBody,
  type EventDraft,
  type PromptFragment,
  type RecordEvent,
  type RunId,
  type ThreadId,
  type ToolDefinition,
} from '@dltech/atlas-core'
import type { HookChainArgs } from '@dltech/atlas-agent'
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
import type { SdkRecord } from './store-record'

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
  subscriptions: EMPTY_SUBSCRIPTIONS,
  artifacts: EMPTY_ARTIFACTS,
} as PodControl

const draftsOf = (drafts: readonly unknown[]): EventDraft[] =>
  drafts.filter((draft): draft is EventDraft => eventBodySchema.safeParse(draft).success)

const recordLogOf = (args: {
  schema: ReturnType<typeof eventSchemaOf>
  events: readonly Event[]
}): readonly RecordEvent[] => {
  let prevHash = GENESIS_HASH
  const log: RecordEvent[] = []
  for (const event of args.events) {
    const parsed = args.schema.safeParse({ ...event, epoch: 0, prevHash })
    if (!parsed.success) continue
    log.push(parsed.data)
    prevHash = chainHash(parsed.data)
  }
  return log
}

export type PluginComposition = {
  composed: ComposedPod
  context: PluginPodContext
  hooksArgs: HookChainArgs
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
}): PluginComposition => {
  const composed = composePod(args.plugins.map((plugin) => plugin.pod))
  const { record, intake, threadId } = args
  const eventSchema = eventSchemaOf(args.plugins)
  const context = {
    sessionId: args.sessionId,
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
      await record.append({ threadId, runId: args.newRunId(), drafts: draftsOf(drafts) })
    },
    notify: async (event: EventBody) => {
      intake.enqueue({ drafts: [event] })
    },
    view: unsupported('view'),
    history: async () =>
      recordLogOf({ schema: eventSchema, events: await record.composedEvents({ threadId }) }),
    events: () => recordLogOf({ schema: eventSchema, events: record.eventsOf(threadId) }),
    call: unsupported('call'),
    live: () => undefined,
    onDaemonEvent: unsupported('onDaemonEvent'),
    log: () => undefined,
  } as PluginPodContext
  return {
    composed,
    context,
    hooksArgs: composed.hooks(context),
    tools: composed.tools(context),
    prompts: composed.prompts,
  }
}
