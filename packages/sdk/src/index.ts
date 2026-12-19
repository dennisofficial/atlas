import { createEventBodySchema, toThreadId } from '@dltech/atlas-core'
import {
  ETurnStatus,
  HookChain,
  HookedToolDispatcher,
  LoopTurnRunner,
  committedSinceLastMessage,
  deferredListingHook,
  type TurnOutcome,
} from '@dltech/atlas-agent'
import { normalizeProviderFailure } from '@dltech/atlas-model-runtime/failure'
import { eventSchemaOf, mergeHooks } from '@dltech/atlas-plugin-sdk'

import { approvalDispatcher } from './approvals'
import { TurnControls } from './controls'
import { createSdkAnalytics } from './analytics'
import { toolDefinitionsOf } from './ai-tools'
import { EventHub } from './events'
import { RandomIds } from './ids'
import { SdkIntake } from './intake'
import { laneDraftOf } from './lanes'
import { finalReply, lastAssistantText } from './last-text'
import { buildPlugins, BUILTIN_PLUGIN_NAMES } from './plugins'
import { buildAssembly } from './prompt'
import { recordLogOf } from './record-log'
import { sdkRetry } from './retry'
import { SdkRecord } from './store-record'
import { inMemoryStore } from './store'
import { SpendLedger, turnCostOf } from './spend-ledger'
import { SwitchableModelPort } from './switchable-model'
import { buildTooling, selectedToolNames } from './tools'
import { TurnDriver } from './turn-driver'
import type { Agent, CreateAgentOptions, ModelAnswer, ModelSource } from './types'

export { asAiSdkAgent, type AtlasAiSdkAgent } from './vercel'
export { restoreChat, type RestoredChat, type RestoreChatOptions } from './vercel/chat'
export * from './lifecycle'
export {
  EToolApproval,
  SdkApprovalError,
  type ApprovalAnswer,
  type ToolApproval,
  type ToolApprovalRequest,
} from './approvals'
export {
  EStopReason,
  SdkOutputError,
  SdkCostUnknownError,
  type ControlOptions,
  type ControlState,
  type StopReason,
} from './controls'
export { sqliteRuntime, postgresRuntime, type PostgresPool } from './runtime/backends'
export * from './runtime'

/** One event from the agent: a step event, a record `event`, or a `turn-end`. */
export type { AgentEvent, AgentEventOf } from './events'
/** The store the agent reads and appends thread rows to. */
export type { EventStore, StoredEvent } from './store'
/** Keep the thread in memory, or in one JSONL file per thread. */
export { fileStore, inMemoryStore } from './store'
/** A plugin appended an event type that no plugin declares, or a member needs the daemon. */
export { SdkEventNotDeclaredError, SdkUnsupportedError } from './errors'
/** Build a plugin with the unused slots filled from `tools`, `hooks`, `prompts` and `events`. */
export { defineSdkPlugin, type SdkPluginArgs } from './define-plugin'
/** The agent handle, its options, and the model shapes it accepts. */
export type {
  Agent,
  CreateAgentOptions,
  ModelAnswer,
  ModelSource,
  SendInput,
  TurnResult,
} from './types'
/** The lane a `send` message is placed in: core's `ELane`, restricted to the four send lanes. */
export { ELane } from '@dltech/atlas-core'
export type { SendLane } from './lanes'
/** A turn's tokens, and its dollars when the model declares a price. */
export type { TurnCost } from './spend-ledger'
/** Supplies compaction, and the loop dependency type that `overrides` picks from. */
export type { ContextRelief, TurnDeps } from '@dltech/atlas-agent'

/** The tool base classes, the effect and path-claim values, and the tool run and outcome types. */
export {
  SchemaTool,
  TAKES_NO_PATHS,
  EToolEffect,
  ToolDefinition,
  TOOL_SEARCH_NAME,
  type ToolRun,
  type ToolOutcome,
  type ToolDeclaration,
} from '@dltech/atlas-core'
/** The turn status values and the outcome that `send` resolves with. */
export { ETurnStatus, type TurnOutcome } from '@dltech/atlas-agent'
/** Build a full plugin with every slot; the SDK runs only its pod slot. */
export { definePlugin, type Plugin } from '@dltech/atlas-plugin-sdk'
/** The hook stage that a plugin hook names in its `order.stage`. */
export { EStage } from '@dltech/atlas-core'
/** Add prompt text to every turn: subclass it with an `id` and `text`, then pass an instance in a plugin's `prompts`. */
export { PromptFragment, type PromptContext } from '@dltech/atlas-core'
/** Implement a model backend: subclass it with an `identity` and a `step` that returns a `ModelStepResult`. */
export {
  ModelPort,
  EFinishReason,
  type ModelStepResult,
  type ProviderIdentity,
  type Assembled,
} from '@dltech/atlas-core'

const isModelFunction = (source: ModelSource): source is () => ModelAnswer | Promise<ModelAnswer> =>
  typeof source === 'function'

const sourceOf = (model: ModelSource): (() => ModelAnswer | Promise<ModelAnswer>) =>
  isModelFunction(model) ? model : () => model

export { webPlugin } from './define-plugin'
export * from './coding-plugins'

/** Build an agent from the options and load its thread from the store. */
export const createAgent = <T = unknown>(options: CreateAgentOptions<T>): Agent<T> => {
  const { runtime } = options
  if (runtime && options.store) throw new Error('Pass either runtime or store, not both')
  const controls = new TurnControls<T>(options)
  const ids = new RandomIds()
  const source = sourceOf(options.model)
  const model = new SwitchableModelPort(source)
  const threadId = toThreadId(options.threadId ?? 'main')
  const cwd = options.cwd ?? process.cwd()
  const hub = new EventHub((event) => controls.observe(event))
  const plugins = options.plugins ?? []
  const store = runtime
    ? {
        kind: 'custom' as const,
        load: (id: string) => runtime.load(id),
        append: async () => {
          throw new Error('Cannot append without a runtime lease')
        },
      }
    : (options.store ?? inMemoryStore())
  const storeKind = store.kind ?? 'custom'
  const analytics = createSdkAnalytics({ option: options.analytics, env: process.env })
  const spendLedger = new SpendLedger()
  const recordSchema = eventSchemaOf(plugins)
  const intake = new SdkIntake({ runtime, threadId })
  const record = new SdkRecord({
    ids,
    store,
    bodySchema: createEventBodySchema({ pluginBodies: plugins.flatMap((plugin) => plugin.events) }),
    onEvents: (events) => {
      for (const event of events) hub.emit({ type: 'event', event })
    },
  })
  const plugin = buildPlugins({
    plugins,
    sessionId: threadId,
    workspaceDirectory: cwd,
    record,
    intake,
    threadId,
    newRunId: () => ids.nextRunId(),
    deliver: (input) => driver.deliver(input),
    deliverIntoRunning: (input) => driver.deliverIntoRunning(input),
    busy: () => driver.busy(),
  })
  const tooling = buildTooling({
    definitions: [...toolDefinitionsOf(options.tools), ...plugin.tools],
    selected: () => selectedToolNames(record.eventsOf(threadId)),
  })
  const hooks = new HookChain(
    mergeHooks([
      plugin.hooksArgs,
      {
        beforeTurn: tooling.deferred
          ? [deferredListingHook({ declarations: () => tooling.registry.declarations() })]
          : [],
      },
    ]),
  )
  const deps: ConstructorParameters<typeof LoopTurnRunner>[0] = {
    record,
    modelContext: record,
    model,
    ids,
    assembly: buildAssembly({
      systemPrompt: controls.systemPrompt(options.systemPrompt),
      prompts: plugin.prompts,
      tools: tooling.declarations,
      provider: () => model.identity,
      launchDirectory: cwd,
    }),
    tools: tooling.declarations,
    dispatch: approvalDispatcher({
      dispatcher: new HookedToolDispatcher({ registry: tooling.registry, hooks }),
      tools: options.tools,
      toolApproval: options.toolApproval,
    }),
    hooks,
    intake,
    output: {
      emit: (event) => hub.emit(event),
    },
    launchDirectory: cwd,
    normalizeFailure: normalizeProviderFailure,
    retry: sdkRetry,
    spend: { ledger: spendLedger },
    contextRelief: options.contextRelief,
  }
  Object.assign(deps, options.overrides ?? {})
  const runner = new LoopTurnRunner(deps)
  analytics?.captureAgentCreated({
    toolCount: tooling.registry.declarations().length,
    pluginNames: plugins
      .filter((plugin) => BUILTIN_PLUGIN_NAMES.has(plugin.name))
      .map((plugin) => plugin.name),
    customPluginCount: plugins.filter((plugin) => !BUILTIN_PLUGIN_NAMES.has(plugin.name)).length,
    storeKind,
  })
  const reportTurn = (outcome: TurnOutcome): void => {
    if (analytics === undefined) return
    try {
      const cost = turnCostOf({
        spend: spendLedger.lastForRun(outcome.runId),
        cost: model.traits().cost,
      })
      const identity = model.identity
      const toolCalls = record
        .eventsOf(threadId)
        .filter((event) => event.runId === outcome.runId && event.type === 'tool-called').length
      const failureKind = outcome.status === ETurnStatus.Failed ? outcome.failure?.kind : undefined
      analytics.captureTurnEnded({
        status: outcome.status,
        providerId: identity.id,
        modelId: identity.modelId,
        steps: cost.steps,
        toolCalls,
        durationMs: cost.durationMs,
        ...(cost.inputTokens === undefined ? {} : { inputTokens: cost.inputTokens }),
        ...(cost.outputTokens === undefined ? {} : { outputTokens: cost.outputTokens }),
        ...(cost.cacheReadTokens === undefined ? {} : { cacheReadTokens: cost.cacheReadTokens }),
        ...(failureKind === undefined ? {} : { failureKind }),
      })
    } catch {}
  }
  const history = async () => {
    const events = runtime ? await runtime.load(threadId) : await record.rows(threadId)
    return recordLogOf({ schema: recordSchema, events })
  }
  const driver = new TurnDriver<T>({
    runtime,
    controls,
    record,
    ids,
    tooling,
    result: async (outcome) => {
      const row = spendLedger.lastForRun(outcome.runId)
      return {
        ...outcome,
        text:
          outcome.status === ETurnStatus.Completed
            ? finalReply({ events: record.eventsOf(threadId), runId: outcome.runId })?.text
            : undefined,
        spend:
          row === undefined ? undefined : turnCostOf({ spend: row, cost: model.traits().cost }),
      }
    },
    runner,
    intake,
    hub,
    threadId,
    reportTurn,
    resolveModel: () => model.resolve(),
    interruptedOutcome: () => {
      const events = record.eventsOf(threadId)
      return {
        status: ETurnStatus.Interrupted,
        runId: events.at(-1)?.runId ?? ids.nextRunId(),
        committed: committedSinceLastMessage(events),
      }
    },
  })
  return {
    status: () => driver.status(),
    snapshot: async () => {
      const { events, status } = await driver.snapshot()
      return { status, rows: recordLogOf({ schema: recordSchema, events }) }
    },
    pause: () => driver.pause(),
    stop: () => driver.stop(),
    send: (input) => driver.send(input),
    enqueue: (input, options) => intake.post(laneDraftOf(input), options),
    resume: () => driver.resume(),
    respondToApproval: (answer) => driver.respondToApproval(answer),
    interrupt: () => driver.interrupt(),
    on: (kind, listener) => hub.on(kind, listener),
    events: () => hub.events(),
    history,
    lastText: async () => lastAssistantText(await history()),
  }
}
