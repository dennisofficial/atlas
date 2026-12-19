import { createEventBodySchema, DEFAULT_COMPACTION, toThreadId } from '@dltech/atlas-core'
import {
  ETurnStatus,
  HookChain,
  HookedToolDispatcher,
  LoopTurnRunner,
  TracedModel,
  committedSinceLastMessage,
  deferredListingHook,
} from '@dltech/atlas-agent'
import { normalizeProviderFailure } from '@dltech/atlas-model-runtime/failure'
import { eventSchemaOf, mergeHooks } from '@dltech/atlas-plugin-sdk'
import { otelTracer } from '@dltech/atlas-observability/node'

import { approvalDispatcher } from './approvals'
import { DefaultCompaction } from './compaction/default-compaction'
import { FINAL_ANSWER_TOOL_NAME, ResultGate, TurnControls } from './controls'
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
import { SwitchableModelPort, type ModelSourceAnswer } from './switchable-model'
import { buildTooling, selectedToolNames } from './tools'
import { createSandboxSession } from './sandbox/handle'
import { recordSandboxStateStore, sandboxStatePlugin } from './sandbox/state'
import { sandboxTools } from './sandbox/tools'
import type { SandboxSession } from './sandbox/types'
import { TurnDriver } from './turn-driver'
import { turnReporter } from './turn-report'
import type { Agent, CreateAgentOptions, ModelSource } from './types'

const isModelFunction = (
  source: ModelSource,
): source is () => ModelSourceAnswer | Promise<ModelSourceAnswer> => typeof source === 'function'

const sourceOf = (model: ModelSource): (() => ModelSourceAnswer | Promise<ModelSourceAnswer>) =>
  isModelFunction(model) ? model : () => model

const traceOf = (otel: CreateAgentOptions['otel']) =>
  otel === false
    ? undefined
    : otelTracer({
        ...(otel?.agentName === undefined ? {} : { agentName: otel.agentName }),
      })

/** Build an agent from the options and load its thread from the store. */
export const createAgent = <T = unknown>(options: CreateAgentOptions<T>): Agent<T> => {
  const { runtime } = options
  if (runtime && options.store) throw new Error('Pass either runtime or store, not both')
  const controls = new TurnControls(options)
  const compactionSettings =
    options.contextRelief !== undefined || options.compaction === false
      ? undefined
      : { ...DEFAULT_COMPACTION, ...(options.compaction ?? {}) }
  const gate =
    options.output === undefined
      ? undefined
      : new ResultGate<T>({
          schema: options.output,
          retries: options.outputRetries ?? 3,
          ...(options.outputValidate === undefined ? {} : { validate: options.outputValidate }),
        })
  const ids = new RandomIds()
  const source = sourceOf(options.model)
  const threadId = toThreadId(options.threadId ?? 'main')
  const trace = options.overrides?.trace ?? traceOf(options.otel)
  const model = new SwitchableModelPort(source, {
    ...(options.providerOptions === undefined ? {} : { providerOptions: options.providerOptions }),
    ...(options.telemetry === undefined ? {} : { telemetry: options.telemetry }),
  })
  const tracedModel = trace === undefined ? model : new TracedModel({ inner: model, trace })
  const cwd = options.cwd ?? process.cwd()
  const hub = new EventHub((event) => controls.observe(event))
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
    bodySchema: createEventBodySchema({ pluginBodies: plugins.flatMap((plugin) => plugin.events) }),
    onEvents: (events) => {
      for (const event of events) hub.emit({ type: 'event', event })
    },
  })
  const sandbox: SandboxSession | undefined =
    options.sandbox === undefined
      ? undefined
      : 'runtime' in options.sandbox
        ? options.sandbox
        : createSandboxSession({
            provider: options.sandbox,
            threadId,
            workspaceDirectory: cwd,
            stateStore:
              options.sandboxStateStore ??
              recordSandboxStateStore({
                record,
                threadId,
                newRunId: () => ids.nextRunId(),
              }),
            idleTimeoutMs: options.sandboxIdleTimeoutMs,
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
  })
  const tools =
    options.tools === undefined && sandbox !== undefined ? sandboxTools({ sandbox }) : options.tools
  const tooling = buildTooling({
    definitions: [
      ...toolDefinitionsOf(tools),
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
    model: tracedModel,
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
    dispatch: approvalDispatcher({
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
    hooks,
    intake,
    output: {
      emit: (event) => hub.emit(event),
    },
    launchDirectory: cwd,
    normalizeFailure: normalizeProviderFailure,
    retry: sdkRetry,
    spend: { ledger: spendLedger },
    contextRelief:
      options.contextRelief ??
      (compactionSettings === undefined
        ? undefined
        : new DefaultCompaction({ model, record, ids, settings: compactionSettings })),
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
        spend:
          row === undefined ? undefined : turnCostOf({ spend: row, cost: model.traits().cost }),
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
  return {
    status: () => driver.status(),
    snapshot: async () => {
      const { events, status } = await driver.snapshot()
      return { status, rows: recordLogOf({ schema: recordSchema, events }) }
    },
    pause: () => driver.pause(),
    stop: async () => {
      const status = await driver.stop()
      await sandbox?.end('completed')
      return status
    },
    close: async () => {
      const status = await driver.stop()
      await sandbox?.close()
      return status
    },
    send: (input) => driver.send(input),
    enqueue: (input, options) => intake.post(laneDraftOf(input), options),
    resume: () => driver.resume(),
    respondToApproval: (answer) => driver.respondToApproval(answer),
    interrupt: () => driver.interrupt(),
    on: (kind, listener) => hub.on(kind, listener),
    events: () => hub.events(),
    history,
    lastText: async () => lastAssistantText(await history()),
    ...(options.redact === undefined ? {} : { redact: options.redact }),
  }
}
