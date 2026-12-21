import { createEventBodySchema, toThreadId } from '@dltech/atlas-core'
import {
  ETurnStatus,
  HookChain,
  HookedToolDispatcher,
  LoopTurnRunner,
  committedSinceLastMessage,
  deferredListingHook,
} from '@dltech/atlas-agent'
import { normalizeProviderFailure } from '@dltech/atlas-model-runtime/failure'
import { eventSchemaOf, mergeHooks } from '@dltech/atlas-plugin-sdk'

import { approvalDispatcher } from './approvals'
import { FINAL_ANSWER_TOOL_NAME, TurnControls } from './controls'
import { observedDispatcher, observedModel } from './activity'
import { createSdkAnalytics } from './analytics'
import { toolDefinitionsOf } from './ai-tools'
import { finalReply } from './last-text'
import { TurnDriver } from './turn-driver'
import { agentOf } from './agent-driver'
import { controlsOf, modelOf, reliefOf, sandboxOf, toolsOf } from './agent-setup'
import { EventHub } from './events'
import { RandomIds } from './ids'
import { SdkIntake } from './intake'
import { buildPlugins, BUILTIN_PLUGIN_NAMES } from './plugins'
import { buildAssembly } from './prompt'
import { sdkRetry } from './retry'
import { SdkRecord } from './store-record'
import { inMemoryStore } from './store'
import { SpendLedger } from './spend-ledger'
import { buildTooling, selectedToolNames } from './tools'
import { sandboxStatePlugin } from './sandbox/state'
import { turnReporter } from './turn-report'
import type { Agent, CreateAgentOptions } from './types'

/** Build an agent from the options and load its thread from the store. */
export const createAgent = <T = unknown>(options: CreateAgentOptions<T>): Agent<T> => {
  const { runtime } = options
  if (runtime && options.store) throw new Error('Pass either runtime or store, not both')
  const controls = new TurnControls(options)
  const { compactionSettings, gate } = controlsOf(options)
  const ids = new RandomIds()
  const { model, tracedModel, trace } = modelOf(options)
  const threadId = toThreadId(options.threadId ?? 'main')
  const cwd = options.cwd ?? process.cwd()
  const hub = new EventHub((event) => controls.observe(event), options.redact)
  const userPlugins = options.plugins ?? []
  const plugins =
    options.sandbox === undefined ? userPlugins : [...userPlugins, sandboxStatePlugin()]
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
    redact: options.redact,
    recordSchema,
    bodySchema: createEventBodySchema({ pluginBodies: plugins.flatMap((plugin) => plugin.events) }),
    onEvents: (events) => {
      for (const event of events) hub.emit({ type: 'event', event })
    },
  })
  const sandbox = sandboxOf({ options, record, ids, threadId, cwd })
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
    definitions: [
      ...toolDefinitionsOf(toolsOf(options, sandbox)),
      ...plugin.tools,
      ...(gate === undefined ? [] : [gate.tool()]),
    ],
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
    model: observedModel({
      inner: tracedModel,
      ...(options.onActivity === undefined ? {} : { onActivity: options.onActivity }),
      ...(options.modelTimeoutMs === undefined ? {} : { modelTimeoutMs: options.modelTimeoutMs }),
    }),
    ids,
    assembly: buildAssembly({
      systemPrompt: gate === undefined ? options.systemPrompt : gate.prompt(options.systemPrompt),
      prompts: plugin.prompts,
      tools: tooling.declarations,
      provider: () => model.identity,
      launchDirectory: cwd,
      ...(compactionSettings === undefined
        ? {}
        : { toolResultChars: compactionSettings.toolResultChars }),
    }),
    tools: tooling.declarations,
    dispatch: observedDispatcher({
      inner: approvalDispatcher({
        dispatcher: new HookedToolDispatcher({
          registry: tooling.registry,
          hooks,
          ...(trace === undefined ? {} : { trace }),
          ...(sandbox === undefined
            ? {}
            : {
                sandbox: {
                  files: () => sandbox.files(),
                  processes: () => sandbox.processes(),
                  workspaceRoot: () => sandbox.root(),
                },
              }),
        }),
        tools: options.tools,
        toolApproval: options.toolApproval,
        ...(gate === undefined ? {} : { bypass: [FINAL_ANSWER_TOOL_NAME] }),
      }),
      ...(options.onActivity === undefined ? {} : { onActivity: options.onActivity }),
      ...(options.toolTimeoutMs === undefined ? {} : { toolTimeoutMs: options.toolTimeoutMs }),
      ...(options.toolTimeouts === undefined ? {} : { toolTimeouts: options.toolTimeouts }),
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
    preferBilledUsd: true,
    contextRelief: reliefOf({ options, compactionSettings, model: tracedModel, record, ids }),
    ...(gate === undefined ? {} : { endsTurn: (call) => gate.endsTurn(call) }),
    ...(trace === undefined ? {} : { trace }),
  }

  Object.assign(deps, options.overrides ?? {})
  const runner = new LoopTurnRunner(deps)

  analytics?.captureAgentCreated({
    toolCount: tooling.registry.declarations().length,
    pluginNames: userPlugins
      .filter((plugin) => BUILTIN_PLUGIN_NAMES.has(plugin.name))
      .map((plugin) => plugin.name),
    customPluginCount: userPlugins.filter((plugin) => !BUILTIN_PLUGIN_NAMES.has(plugin.name))
      .length,
    storeKind,
  })
  const reportTurn = turnReporter({
    analytics,
    spendLedger,
    model,
    events: () => record.eventsOf(threadId),
  })
  const driver = new TurnDriver<T>({
    runtime,
    controls,
    record,
    ids,
    tooling,
    beginSpend: () => spendLedger.mark(),
    turnSpend: (mark) => spendLedger.costSince({ threadId, mark, cost: model.traits().cost }),
    result: async (outcome, spendMark) => {
      const output =
        gate !== undefined && outcome.status === ETurnStatus.Completed
          ? gate.output(record.eventsOf(threadId))
          : undefined
      return {
        ...outcome,
        text:
          outcome.status === ETurnStatus.Completed
            ? finalReply({ events: record.eventsOf(threadId), runId: outcome.runId })?.text
            : undefined,
        spend: spendLedger.costSince({ threadId, mark: spendMark, cost: model.traits().cost }),
        ...(output === undefined ? {} : { output }),
      }
    },
    resetResult: () => gate?.reset(),
    settledResult: () => {
      if (gate === undefined) return false
      const events = record.eventsOf(threadId)
      const last = events.at(-1)
      if (last?.type !== 'tool-result' || last.name !== FINAL_ANSWER_TOOL_NAME) return false
      return gate.resultOf(events).ok
    },
    continueTurn: async (outcome) =>
      gate === undefined || outcome.status !== ETurnStatus.Completed
        ? undefined
        : gate.followUp(record.eventsOf(threadId)),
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
  return agentOf<T>({
    options,
    record,
    recordSchema,
    threadId,
    driver,
    intake,
    hub,
    sandbox,
  })
}
