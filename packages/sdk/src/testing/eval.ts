import { createAgent as createAgentOf } from '../create-agent'
import type { Agent, CreateAgentOptions, ModelAnswer, ModelSource } from '../types'
import { EvalContext, type EvalAssertion } from './eval-context'
import type { JudgeModel } from './judge'

export type JudgeModelSource = JudgeModel | (() => JudgeModel | Promise<JudgeModel>)

export type EvalDefinition<T = unknown> = {
  /** The name the runner reports, and the test title when you use it directly. */
  name: string
  /** One line that says what the eval checks. */
  description?: string | undefined
  /** The model for the built agent, or a factory that builds a fresh one for each run. */
  model?: ModelSource | undefined
  /** The judge model `t.judge` uses, or a factory that builds a fresh one for each run. */
  judge?: JudgeModelSource | undefined
  /** The score `t.judge` must reach when a call sets no threshold. Defaults to `0.5`. */
  judgeThreshold?: number | undefined
  /** An agent to run, or a factory that builds one for this run. */
  agent?: Agent<T> | (() => Agent<T> | Promise<Agent<T>>) | undefined
  /** The options to build the agent with. Use it instead of `agent`. */
  createAgent?:
    | (Omit<CreateAgentOptions<T>, 'model'> & { model?: ModelSource | undefined })
    | undefined
  /** Send messages and record assertions. */
  run: (t: EvalContext<T>) => void | Promise<void>
  /** Fail the eval after this long. */
  timeoutMs?: number | undefined
}

export type EvalResult = {
  /** The eval's name. */
  name: string
  /** True when the run finished, nothing threw and every assertion passed. */
  passed: boolean
  /** Every assertion in the order it was recorded. */
  assertions: readonly EvalAssertion[]
  /** The assertions that failed. */
  failures: readonly EvalAssertion[]
  /** What stopped the run, when something threw. */
  error?: Error | undefined
}

/** An eval did not pass. Its message names every failed assertion. */
export class EvalFailure extends Error {
  readonly result: EvalResult

  constructor(result: EvalResult) {
    super(messageOf(result))
    this.name = 'EvalFailure'
    this.result = result
  }
}

const messageOf = (result: EvalResult): string => {
  const lines = [
    ...result.failures.map(
      (failure) => `- ${failure.name}${failure.detail === undefined ? '' : `: ${failure.detail}`}`,
    ),
    ...(result.error === undefined ? [] : [`- ${result.error.message}`]),
  ]
  return [`Eval "${result.name}" failed.`, ...lines].join('\n')
}

const plainer = (error: unknown): Error =>
  error instanceof Error ? error : new Error(String(error))

const timeoutOf = (ms: number): { promise: Promise<never>; clear: () => void } => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const promise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`the eval did not finish in ${ms} ms`)), ms)
  })
  return {
    promise,
    clear: () => {
      if (timer !== undefined) clearTimeout(timer)
    },
  }
}

const modelOf = async (source: ModelSource): Promise<ModelAnswer | string> =>
  typeof source === 'function' ? await source() : source

const judgeOf = async (source: JudgeModelSource): Promise<JudgeModel> =>
  typeof source === 'function' ? await source() : source

const agentOf = async <T>(definition: EvalDefinition<T>): Promise<Agent<T>> => {
  if (definition.agent !== undefined) {
    return typeof definition.agent === 'function' ? await definition.agent() : definition.agent
  }
  const options = definition.createAgent
  if (options === undefined)
    throw new Error('defineEval needs an `agent` or `createAgent` options.')
  const source = options.model ?? definition.model
  if (source === undefined) {
    throw new Error(
      'defineEval needs a `model` on the eval or on `createAgent` to build the agent.',
    )
  }
  return createAgentOf<T>({ ...options, model: await modelOf(source) })
}

const validate = <T>(definition: EvalDefinition<T>): void => {
  if (definition.name.trim() === '') throw new Error('defineEval needs a `name`.')
  if (typeof definition.run !== 'function') throw new Error('defineEval needs a `run(t)` function.')
  if (definition.agent !== undefined && definition.createAgent !== undefined) {
    throw new Error('defineEval takes `agent` or `createAgent`, not both.')
  }
  if (definition.agent === undefined && definition.createAgent === undefined) {
    throw new Error('defineEval needs an `agent` or `createAgent` options.')
  }
  if (definition.timeoutMs !== undefined && !(definition.timeoutMs > 0)) {
    throw new Error('defineEval `timeoutMs` must be a positive number.')
  }
}

/** Declare one eval. It validates its arguments and returns the definition unchanged. */
export const defineEval = <T = unknown>(definition: EvalDefinition<T>): EvalDefinition<T> => {
  validate(definition)
  return definition
}

/** Run one eval and report every assertion, without throwing on a failed eval. */
export const runEval = async <T>(definition: EvalDefinition<T>): Promise<EvalResult> => {
  const assertions: EvalAssertion[] = []
  let agent: Agent<T> | undefined
  let error: Error | undefined
  const timer = definition.timeoutMs === undefined ? undefined : timeoutOf(definition.timeoutMs)
  try {
    const work = async (): Promise<void> => {
      agent = await agentOf(definition)
      const judge = definition.judge === undefined ? undefined : await judgeOf(definition.judge)
      const t = new EvalContext<T>({
        agent,
        assertions,
        ...(judge === undefined ? {} : { judge }),
        ...(definition.judgeThreshold === undefined
          ? {}
          : { judgeThreshold: definition.judgeThreshold }),
      })
      await definition.run(t)
    }
    await (timer === undefined ? work() : Promise.race([work(), timer.promise]))
  } catch (caught) {
    error = plainer(caught)
  } finally {
    timer?.clear()
    await agent?.close?.().catch(() => undefined)
  }
  const failures = assertions.filter((assertion) => !assertion.ok)
  return {
    name: definition.name,
    passed: error === undefined && failures.length === 0,
    assertions,
    failures,
    ...(error === undefined ? {} : { error }),
  }
}

/** Run one eval inside a test and throw with every failure when it does not pass. */
export const expectEval = async <T>(definition: EvalDefinition<T>): Promise<EvalResult> => {
  const result = await runEval(definition)
  if (!result.passed) throw new EvalFailure(result)
  return result
}
