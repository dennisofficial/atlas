import { DEFAULT_COMPACTION, type ModelPort, type ThreadId } from '@dltech/atlas-core'
import { TracedModel } from '@dltech/atlas-agent'
import { otelTracer } from '@dltech/atlas-observability/node'

import { DefaultCompaction } from './compaction/default-compaction'
import { ResultGate } from './controls'
import { RandomIds } from './ids'
import { createSandboxSession } from './sandbox/handle'
import { recordSandboxStateStore } from './sandbox/state'
import { sandboxTools } from './sandbox/tools'
import type { SandboxSession, SandboxStateStore } from './sandbox/types'
import type { SdkRecord } from './store-record'
import { SwitchableModelPort, type ModelSourceAnswer } from './switchable-model'
import { redactText } from './redact'
import type { CreateAgentOptions, ModelSource } from './types'

const isModelFunction = (
  source: ModelSource,
): source is () => ModelSourceAnswer | Promise<ModelSourceAnswer> => typeof source === 'function'

const sourceOf = (model: ModelSource): (() => ModelSourceAnswer | Promise<ModelSourceAnswer>) =>
  isModelFunction(model) ? model : () => model

const traceOf = (options: Pick<CreateAgentOptions<unknown>, 'otel' | 'redact'>) => {
  const { otel, redact } = options
  if (otel === false) return undefined
  const scrub = redact === undefined ? undefined : (text: string) => redactText(redact, text)
  return otelTracer({
    ...(otel?.agentName === undefined ? {} : { agentName: otel.agentName }),
    ...(scrub === undefined ? {} : { scrub }),
  })
}

const telemetryOf = (
  options: Pick<CreateAgentOptions<unknown>, 'redact' | 'telemetry'>,
): CreateAgentOptions<unknown>['telemetry'] => {
  const { telemetry, redact } = options
  if (redact === undefined) return telemetry
  return {
    ...telemetry,
    recordInputs: telemetry?.recordInputs ?? false,
    recordOutputs: telemetry?.recordOutputs ?? false,
  }
}

export const modelOf = <T>(options: CreateAgentOptions<T>) => {
  const source = sourceOf(options.model)
  const trace = options.overrides?.trace ?? traceOf(options)
  const telemetry = telemetryOf(options)
  const model = new SwitchableModelPort(source, {
    ...(options.providerOptions === undefined ? {} : { providerOptions: options.providerOptions }),
    ...(telemetry === undefined ? {} : { telemetry }),
  })
  const tracedModel = trace === undefined ? model : new TracedModel({ inner: model, trace })
  return { source, model, tracedModel, trace }
}

export const controlsOf = <T>(options: CreateAgentOptions<T>) => {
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
  return { compactionSettings, gate }
}

export const reliefOf = <T>(args: {
  options: CreateAgentOptions<T>
  compactionSettings: ReturnType<typeof controlsOf<T>>['compactionSettings']
  model: Pick<ModelPort, 'step' | 'identity' | 'traits'>
  record: SdkRecord
  ids: RandomIds
}) =>
  args.options.contextRelief ??
  (args.compactionSettings === undefined
    ? undefined
    : new DefaultCompaction({
        model: args.model,
        record: args.record,
        ids: args.ids,
        settings: args.compactionSettings,
      }))

export const sandboxOf = <T>(args: {
  options: CreateAgentOptions<T>
  record: SdkRecord
  ids: RandomIds
  threadId: ThreadId
  cwd: string
}): SandboxSession | undefined => {
  const sandbox = args.options.sandbox
  if (sandbox === undefined) return undefined
  if ('runtime' in sandbox) return sandbox
  const stateStore: SandboxStateStore =
    args.options.sandboxStateStore ??
    recordSandboxStateStore({
      record: args.record,
      threadId: args.threadId,
      newRunId: () => args.ids.nextRunId(),
    })
  return createSandboxSession({
    provider: sandbox,
    threadId: args.threadId,
    workspaceDirectory: args.cwd,
    stateStore,
    idleTimeoutMs: args.options.sandboxIdleTimeoutMs,
  })
}

export const toolsOf = <T>(options: CreateAgentOptions<T>, sandbox: SandboxSession | undefined) =>
  options.tools === undefined && sandbox !== undefined ? sandboxTools({ sandbox }) : options.tools
