import { createEventBodySchema, parseRef, toThreadId, type ModelPort } from '@dltech/atlas-core'
import {
  ETurnStatus,
  HookChain,
  HookedToolDispatcher,
  LoopTurnRunner,
  deferredListingHook,
} from '@dltech/atlas-agent'
import { createAgentModel, normalizeProviderFailure } from '@dltech/atlas-model-runtime'
import {
  EMPTY_CONTROL,
  definePlugin,
  eventSchemaOf,
  mergeHooks,
  type Plugin,
} from '@dltech/atlas-plugin-sdk'
import { webCoreSlots } from '@dltech/atlas-plugin-web/core'
import { webPodOf } from '@dltech/atlas-plugin-web/pod'

import { ModelAuthCredentials, type ModelAuth } from './auth'
import { EAgentEvent, EventHub, agentEventOfOutput } from './events'
import { RandomIds } from './ids'
import { SdkIntake } from './intake'
import { lastAssistantText } from './last-text'
import { buildPlugins } from './plugins'
import { buildAssembly } from './prompt'
import { recordLogOf } from './record-log'
import { sdkRetry } from './retry'
import { SdkRecord } from './store-record'
import { inMemoryStore } from './store'
import { SwitchableModelPort } from './switchable-model'
import { buildTooling, selectedToolNames } from './tools'
import { TurnDriver } from './turn-driver'
import type { Agent, CreateAgentOptions, ModelOptions } from './types'

export { EAgentEvent } from './events'
export type { AgentEvent, AgentEventOf } from './events'
export type { EventStore, StoredEvent } from './store'
export { fileStore, inMemoryStore } from './store'
export { SdkEventNotDeclaredError, SdkUnsupportedError } from './errors'
export { MissingCredentialsError } from './errors'
export { TokenCredentials, ModelAuthCredentials } from './auth'
export type { ModelAuth, OauthToken, ProviderId } from './auth'
export { defineSdkPlugin, type SdkPluginArgs } from './define-plugin'
export type {
  Agent,
  CreateAgentOptions,
  ModelAnswer,
  ModelOptions,
  ModelSource,
  SdkOverrides,
} from './types'
export type {
  ApplyLoopCut,
  ContextRelief,
  LoopWatch,
  NormalizeFailure,
  RetryDeps,
  TurnLedgerDeps,
} from '@dltech/atlas-agent'
export type { LogPort, TracePort } from '@dltech/atlas-observability'
export type { ChunkFilter } from '@dltech/atlas-core'

export {
  SchemaTool,
  TAKES_NO_PATHS,
  EToolEffect,
  ToolDefinition,
  TOOL_SEARCH_NAME,
  type ToolRun,
  type ToolOutcome,
  type ToolDeclaration,
  EEffort,
  type CredentialPort,
} from '@dltech/atlas-core'
export { ETurnStatus, type TurnOutcome } from '@dltech/atlas-agent'
export { definePlugin, type Plugin } from '@dltech/atlas-plugin-sdk'
export { createAgentModel, StaticKeyCredentials } from '@dltech/atlas-model-runtime'

const buildPort = (args: {
  options: ModelOptions
  env: Record<string, string | undefined>
  latestAuth: () => ModelAuth | undefined
}): ModelPort => {
  const ref = parseRef(args.options.name)
  if (ref === undefined) return createAgentModel(args.options)
  const credentials = new ModelAuthCredentials({
    providerId: ref.providerId,
    env: args.env,
    latestAuth: args.latestAuth,
  })
  const { name, effort, fast, maxTokens, fetch } = args.options
  return createAgentModel({ name, effort, fast, maxTokens, fetch, credentials })
}

export const webPlugin = (options?: { jinaKey?: () => string | undefined }): Plugin =>
  definePlugin({
    name: 'web',
    ...webCoreSlots,
    pod: webPodOf({ jinaKey: options?.jinaKey ?? (() => undefined) }),
    control: EMPTY_CONTROL,
    client: { hooks: [] },
    transport: 'none',
  })

export const createAgent = (options: CreateAgentOptions): Agent => {
  const ids = new RandomIds()
  const source = typeof options.model === 'function' ? options.model : () => options.model
  const model: SwitchableModelPort = new SwitchableModelPort({
    source,
    build: (resolved) =>
      buildPort({
        options: resolved,
        env: process.env,
        latestAuth: () => model.latestAuth(),
      }),
  })
  const threadId = toThreadId(options.threadId ?? 'main')
  const cwd = options.cwd ?? process.cwd()
  const hub = new EventHub()
  const plugins = options.plugins ?? []
  const recordSchema = eventSchemaOf(plugins)
  const record = new SdkRecord({
    ids,
    store: options.store ?? inMemoryStore(),
    bodySchema: createEventBodySchema({ pluginBodies: plugins.flatMap((plugin) => plugin.events) }),
    onEvents: (events) => {
      for (const event of events) hub.emit({ type: EAgentEvent.Event, event })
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
      emit: (event) => {
        const mapped = agentEventOfOutput(event)
        if (mapped !== undefined) hub.emit(mapped)
      },
    },
    launchDirectory: cwd,
    normalizeFailure: normalizeProviderFailure,
    retry: sdkRetry,
    contextRelief: options.contextRelief,
  }
  Object.assign(deps, options.overrides ?? {})
  const runner = new LoopTurnRunner(deps)
  const driver = new TurnDriver({
    runner,
    intake,
    hub,
    threadId,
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
