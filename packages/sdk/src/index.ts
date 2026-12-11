import { toThreadId, type ModelPort } from '@dltech/atlas-core'
import {
  HookChain,
  HookedToolDispatcher,
  LoopTurnRunner,
  deferredListingHook,
} from '@dltech/atlas-agent'
import { createAgentModel, normalizeProviderFailure } from '@dltech/atlas-model-runtime'
import { EMPTY_CONTROL, definePlugin, mergeHooks, type Plugin } from '@dltech/atlas-plugin-sdk'
import { webCoreSlots } from '@dltech/atlas-plugin-web/core'
import { webPodOf } from '@dltech/atlas-plugin-web/pod'

import { EAgentEvent, EventHub, agentEventOfOutput } from './events'
import { RandomIds } from './ids'
import { SdkIntake } from './intake'
import { buildPlugins } from './plugins'
import { buildAssembly } from './prompt'
import { sdkRetry } from './retry'
import { SdkRecord } from './store-record'
import { inMemoryStore } from './store'
import { buildTooling, selectedToolNames } from './tools'
import { TurnDriver } from './turn-driver'
import type { Agent, CreateAgentOptions, ModelOptions } from './types'

export { EAgentEvent } from './events'
export type { AgentEvent, AgentEventOf } from './events'
export type { EventStore } from './store'
export { fileStore, inMemoryStore } from './store'
export { SdkUnsupportedError } from './errors'
export type { Agent, CreateAgentOptions, ModelOptions } from './types'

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

const modelPortOf = (input: ModelOptions | ModelPort): ModelPort =>
  'step' in input ? input : createAgentModel(input)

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
  const model = modelPortOf(options.model)
  const threadId = toThreadId(options.threadId ?? 'main')
  const cwd = options.cwd ?? process.cwd()
  const hub = new EventHub()
  const record = new SdkRecord({
    ids,
    store: options.store ?? inMemoryStore(),
    onEvents: (events) => {
      for (const event of events) hub.emit({ type: EAgentEvent.Event, event })
    },
  })
  const intake = new SdkIntake()
  const plugin = buildPlugins({
    plugins: options.plugins ?? [],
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
  const runner = new LoopTurnRunner({
    record,
    modelContext: record,
    model,
    ids,
    assembly: buildAssembly({
      systemPrompt: options.systemPrompt,
      prompts: plugin.prompts,
      provider: model.identity,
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
  })
  const driver = new TurnDriver({ runner, intake, hub, threadId })
  return {
    send: (input) => driver.send(input),
    interrupt: () => driver.interrupt(),
    on: (kind, listener) => hub.on(kind, listener),
    events: () => hub.events(),
    history: () => record.composedEvents({ threadId }),
  }
}
