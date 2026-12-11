import { createEventBodySchema, toThreadId } from '@dltech/atlas-core'
import {
  ETurnStatus,
  HookChain,
  HookedToolDispatcher,
  LoopTurnRunner,
  deferredListingHook,
  type TurnOutcome,
} from '@dltech/atlas-agent'
import { normalizeProviderFailure } from '@dltech/atlas-model-runtime'
import {
  EMPTY_CONTROL,
  definePlugin,
  eventSchemaOf,
  mergeHooks,
  type Plugin,
} from '@dltech/atlas-plugin-sdk'
import { webCoreSlots } from '@dltech/atlas-plugin-web/core'
import { webPodOf } from '@dltech/atlas-plugin-web/pod'

import { createSdkAnalytics } from './analytics'
import { EventHub } from './events'
import { RandomIds } from './ids'
import { SdkIntake } from './intake'
import { lastAssistantText } from './last-text'
import { buildPlugins } from './plugins'
import { buildAssembly } from './prompt'
import { recordLogOf } from './record-log'
import { sdkRetry } from './retry'
import { SdkRecord } from './store-record'
import { inMemoryStore } from './store'
import { SpendLedger } from './spend-ledger'
import { SwitchableModelPort } from './switchable-model'
import { buildTooling, selectedToolNames } from './tools'
import { TurnDriver } from './turn-driver'
import type { Agent, CreateAgentOptions, ModelAnswer, ModelSource } from './types'

export type { AgentEvent, AgentEventOf } from './events'
export type { EventStore, StoredEvent } from './store'
export { fileStore, inMemoryStore } from './store'
export { SdkEventNotDeclaredError, SdkUnsupportedError } from './errors'
export { defineSdkPlugin, type SdkPluginArgs } from './define-plugin'
export type { Agent, CreateAgentOptions, ModelAnswer, ModelSource } from './types'
export type { ContextRelief, TurnDeps } from '@dltech/atlas-agent'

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
export { ETurnStatus, type TurnOutcome } from '@dltech/atlas-agent'
export { definePlugin, type Plugin } from '@dltech/atlas-plugin-sdk'

const isModelFunction = (source: ModelSource): source is () => ModelAnswer | Promise<ModelAnswer> =>
  typeof source === 'function'

const sourceOf = (model: ModelSource): (() => ModelAnswer | Promise<ModelAnswer>) =>
  isModelFunction(model) ? model : () => model

const BUILTIN_PLUGIN_NAMES: ReadonlySet<string> = new Set(['web'])

export const webPlugin = (options?: Parameters<typeof webPodOf>[0]): Plugin =>
  definePlugin({
    name: 'web',
    ...webCoreSlots,
    pod: webPodOf(options ?? { jinaKey: () => undefined }),
    control: EMPTY_CONTROL,
    client: { hooks: [] },
    transport: 'none',
  })

export const createAgent = (options: CreateAgentOptions): Agent => {
  const ids = new RandomIds()
  const source = sourceOf(options.model)
  const model = new SwitchableModelPort(source)
  const threadId = toThreadId(options.threadId ?? 'main')
  const cwd = options.cwd ?? process.cwd()
  const hub = new EventHub()
  const plugins = options.plugins ?? []
  const store = options.store ?? inMemoryStore()
  const storeKind = store.kind ?? 'custom'
  const analytics = createSdkAnalytics({ option: options.analytics, env: process.env })
  const spendLedger = new SpendLedger()
  const recordSchema = eventSchemaOf(plugins)
  const record = new SdkRecord({
    ids,
    store,
    bodySchema: createEventBodySchema({ pluginBodies: plugins.flatMap((plugin) => plugin.events) }),
    onEvents: (events) => {
      for (const event of events) hub.emit({ type: 'event', event })
    },
  })
  const intake = new SdkIntake()
  const plugin = buildPlugins({
    plugins,
    sessionId: threadId,
    workspaceDirectory: cwd,
    record,
    intake,
    threadId,
    newRunId: () => ids.nextRunId(),
  })
  const tooling = buildTooling({
    definitions: [...(options.tools ?? []), ...plugin.tools],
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
      systemPrompt: options.systemPrompt,
      prompts: plugin.prompts,
      provider: () => model.identity,
      launchDirectory: cwd,
    }),
    tools: tooling.declarations,
    dispatch: new HookedToolDispatcher({ registry: tooling.registry, hooks }),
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
      const spend = spendLedger.lastForRun(outcome.runId)
      const identity = model.identity
      const toolCalls = record
        .eventsOf(threadId)
        .filter((event) => event.runId === outcome.runId && event.type === 'tool-called').length
      const failureKind = outcome.status === ETurnStatus.Failed ? outcome.failure?.kind : undefined
      analytics.captureTurnEnded({
        status: outcome.status,
        providerId: identity.id,
        modelId: identity.modelId,
        steps: spend?.steps ?? 0,
        toolCalls,
        durationMs: spend?.durationMs ?? 0,
        inputTokens: spend?.inputTokens ?? 0,
        outputTokens: spend?.outputTokens ?? 0,
        cacheReadTokens: spend?.cacheReadTokens ?? 0,
        ...(failureKind === undefined ? {} : { failureKind }),
      })
    } catch {}
  }
  const driver = new TurnDriver({
    runner,
    intake,
    hub,
    threadId,
    reportTurn,
    resolveModel: async () => {
      await model.resolve()
    },
    interruptedOutcome: () => {
      const last = record.eventsOf(threadId).at(-1)
      return {
        status: ETurnStatus.Interrupted,
        runId: last?.runId ?? ids.nextRunId(),
        committed: last !== undefined,
      }
    },
  })
  return {
    send: (input) => driver.send(input),
    interrupt: () => driver.interrupt(),
    on: (kind, listener) => hub.on(kind, listener),
    events: () => hub.events(),
    history: async () => recordLogOf({ schema: recordSchema, events: await record.rows(threadId) }),
    lastText: async () =>
      lastAssistantText(recordLogOf({ schema: recordSchema, events: await record.rows(threadId) })),
  }
}
