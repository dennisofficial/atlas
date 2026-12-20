import {
  EFailover,
  ModelPort,
  type EventDraft,
  type FailoverArgs,
  type FailoverResult,
  type ModelStepResult,
  type ModelTraits,
} from '@dltech/atlas-core'
import { ToolDispatcher, type DispatchArgs } from '@dltech/atlas-agent'

import type { TurnCost } from './spend-ledger'

export enum EActivityKind {
  Model = 'model',
  Tool = 'tool',
}

/** What the agent is doing now: waiting on a model call, or running one tool. */
export type AgentActivity = {
  readonly kind: EActivityKind
  /** The tool the model called, when `kind` is `EActivityKind.Tool`. */
  readonly tool?: string
}

export type ActivityListener = (activity: AgentActivity) => void

/** One model call ran past `modelTimeoutMs` and was aborted. */
export class SdkModelTimeoutError extends Error {
  readonly timeoutMs: number
  spend: TurnCost | undefined = undefined

  constructor(timeoutMs: number) {
    super(`the model call timed out after ${timeoutMs} ms`)
    this.name = 'SdkModelTimeoutError'
    this.timeoutMs = timeoutMs
  }
}

const announce = (args: {
  readonly listener: ActivityListener | undefined
  readonly activity: AgentActivity
}): void => {
  try {
    args.listener?.(args.activity)
  } catch {
    return
  }
}

const callModel = async (args: {
  readonly inner: ModelPort
  readonly params: Parameters<ModelPort['step']>[0]
  readonly timeoutMs: number
}): Promise<ModelStepResult> => {
  const controller = new AbortController()
  const signal = AbortSignal.any([args.params.signal, controller.signal])
  let timer: ReturnType<typeof setTimeout> | undefined
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort()
      reject(new SdkModelTimeoutError(args.timeoutMs))
    }, args.timeoutMs)
  })
  try {
    return await Promise.race([args.inner.step({ ...args.params, signal }), expired])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

class ObservedModel extends ModelPort {
  constructor(
    private readonly args: {
      readonly inner: ModelPort
      readonly onActivity?: ActivityListener | undefined
      readonly timeoutMs?: number | undefined
    },
  ) {
    super()
  }

  get identity(): ModelPort['identity'] {
    return this.args.inner.identity
  }

  override traits(): ModelTraits {
    return this.args.inner.traits?.() ?? {}
  }

  override failover(args: FailoverArgs): Promise<FailoverResult> {
    return this.args.inner.failover?.(args) ?? Promise.resolve({ type: EFailover.None })
  }

  step(params: Parameters<ModelPort['step']>[0]): Promise<ModelStepResult> {
    announce({
      listener: this.args.onActivity,
      activity: { kind: EActivityKind.Model },
    })
    if (this.args.timeoutMs === undefined) return this.args.inner.step(params)
    return callModel({ inner: this.args.inner, params, timeoutMs: this.args.timeoutMs })
  }
}

export const observedModel = (args: {
  readonly inner: ModelPort
  readonly onActivity?: ActivityListener | undefined
  readonly modelTimeoutMs?: number | undefined
}): ModelPort => {
  if (args.onActivity === undefined && args.modelTimeoutMs === undefined) return args.inner
  return new ObservedModel({
    inner: args.inner,
    ...(args.onActivity === undefined ? {} : { onActivity: args.onActivity }),
    ...(args.modelTimeoutMs === undefined ? {} : { timeoutMs: args.modelTimeoutMs }),
  })
}

class ObservedDispatcher extends ToolDispatcher {
  constructor(
    private readonly args: {
      readonly inner: ToolDispatcher
      readonly onActivity?: ActivityListener | undefined
      readonly toolTimeoutMs?: number | undefined
      readonly toolTimeouts?: Readonly<Record<string, number>> | undefined
    },
  ) {
    super()
  }

  dispatch(params: DispatchArgs): Promise<readonly EventDraft[]> {
    const name = params.call.name
    announce({
      listener: this.args.onActivity,
      activity: { kind: EActivityKind.Tool, tool: name },
    })
    const timeoutMs = this.args.toolTimeouts?.[name] ?? this.args.toolTimeoutMs
    if (timeoutMs === undefined) return this.args.inner.dispatch(params)
    return this.args.inner.dispatch({
      ...params,
      signal: AbortSignal.any([params.signal, AbortSignal.timeout(timeoutMs)]),
    })
  }
}

export const observedDispatcher = (args: {
  readonly inner: ToolDispatcher
  readonly onActivity?: ActivityListener | undefined
  readonly toolTimeoutMs?: number | undefined
  readonly toolTimeouts?: Readonly<Record<string, number>> | undefined
}): ToolDispatcher => {
  const quiet = args.onActivity === undefined
  const timed = args.toolTimeoutMs !== undefined || args.toolTimeouts !== undefined
  if (quiet && !timed) return args.inner
  return new ObservedDispatcher(args)
}
