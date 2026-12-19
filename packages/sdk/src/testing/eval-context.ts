import { ETurnStatus } from '@dltech/atlas-agent'
import type { RecordEvent } from '@dltech/atlas-core'
import type { z } from 'zod'

import type { Agent, SendInput, TurnResult } from '../types'
import { judgeAnswer, type JudgeModel, type JudgeResult } from './judge'
import { JSONText, matchesValue, type ToolMatcher } from './match'

export type EvalAssertion = {
  /** What the check looked at. */
  name: string
  /** Whether the check passed. */
  ok: boolean
  /** What the check found, when it failed. */
  detail?: string | undefined
}

export type ApprovalRequest = Pick<FullApproval, 'callId' | 'reason'>

export type ToolCall = Pick<FullToolCall, 'callId' | 'name' | 'input'>

type FullToolCall = Extract<RecordEvent, { type: 'tool-called' }>

type FullApproval = Extract<RecordEvent, { type: 'approval-requested' }>

export type JudgeOptions = {
  /** The value to grade. Defaults to the last turn's text. */
  on?: unknown
  /** The judge model. Defaults to the model `defineEval` names. */
  model?: JudgeModel | undefined
  /** Extra grading instructions. */
  rubric?: string | undefined
  /** The score the grade must reach. Defaults to the eval's `judgeThreshold`, or `0.5`. */
  threshold?: number | undefined
  /** Record the grade as an assertion. Defaults to `true`. */
  record?: boolean | undefined
}

export type EvalContextOptions<T> = {
  agent: Agent<T>
  judge?: JudgeModel | undefined
  judgeThreshold?: number | undefined
  assertions: EvalAssertion[]
}

const statusesOf = (turns: readonly TurnResult[]): string =>
  turns.map((turn) => String(turn.status)).join(', ')

const callsOf = (history: readonly RecordEvent[]): readonly FullToolCall[] =>
  history.filter((event): event is FullToolCall => event.type === 'tool-called')

const inputOfCall = (history: readonly RecordEvent[], callId: string): unknown =>
  callsOf(history).find((call) => call.callId === callId)?.input

/** The `t` an eval's `run` receives: it sends messages and records assertions. */
export class EvalContext<T = unknown> {
  readonly agent: Agent<T>
  readonly turns: TurnResult<T>[] = []
  history: readonly RecordEvent[] = []
  private lastInput: unknown = ''
  private readonly assertions: EvalAssertion[]
  private readonly judgeModel: JudgeModel | undefined
  private readonly judgeThreshold: number | undefined

  constructor(options: EvalContextOptions<T>) {
    this.agent = options.agent
    this.assertions = options.assertions
    this.judgeModel = options.judge
    this.judgeThreshold = options.judgeThreshold
  }

  /** Send a message and return the turn, refreshing the history the assertions read. */
  async send(input: SendInput): Promise<TurnResult<T>> {
    const turn = await this.agent.send(input)
    this.turns.push(turn)
    this.lastInput = typeof input === 'string' ? input : input.text
    this.history = await this.agent.history()
    return turn
  }

  /** Record a check. A failed check makes the eval fail; every check is reported. */
  check(name: string, ok: boolean, detail?: string): void {
    this.assertions.push({ name, ok, ...(ok || detail === undefined ? {} : { detail }) })
  }

  /** Check that every turn so far completed. */
  succeeded(): void {
    const ok =
      this.turns.length > 0 && this.turns.every((turn) => turn.status === ETurnStatus.Completed)
    this.check('every turn completed', ok, `statuses: ${statusesOf(this.turns) || 'no turns'}`)
  }

  /** Check that the agent called a tool, and that its input matches when you pass a matcher. */
  calledTool(name: string, input?: ToolMatcher): ToolCall | undefined {
    const calls = callsOf(this.history).filter((call) => call.name === name)
    if (calls.length === 0) {
      const names = [...new Set(callsOf(this.history).map((call) => call.name))].join(', ')
      this.check(`called ${name}`, false, `no call was recorded; calls: ${names || 'none'}`)
      return undefined
    }
    if (input === undefined) {
      this.check(`called ${name}`, true)
      return calls.at(-1)
    }
    const matched = calls.find((call) => matchesValue(input, call.input))
    this.check(
      `called ${name} with matching input`,
      matched !== undefined,
      `inputs: ${calls.map((call) => JSONText(call.input)).join(', ')}`,
    )
    return matched
  }

  /** Check that the agent never called a tool. */
  didNotCallTool(name: string): void {
    const count = callsOf(this.history).filter((call) => call.name === name).length
    this.check(`did not call ${name}`, count === 0, `${count} call(s) recorded`)
  }

  /** Check that the agent asked for an approval, and that the call's input matches when you pass a matcher. */
  approvalsRequested(input?: ToolMatcher): readonly ApprovalRequest[] {
    const requests = this.history.filter(
      (event): event is FullApproval => event.type === 'approval-requested',
    )
    if (input === undefined) {
      this.check('requested an approval', requests.length > 0)
      return requests
    }
    const matched = requests.filter((request) =>
      matchesValue(input, inputOfCall(this.history, request.callId)),
    )
    this.check(
      'requested an approval for matching input',
      matched.length > 0,
      `requested calls: ${requests.map((request) => request.callId).join(', ') || 'none'}`,
    )
    return matched
  }

  /** Check that the last turn's text contains a value. */
  textContains(value: string): void {
    const text = this.lastTurn()?.text ?? ''
    this.check(
      `final text contains ${JSON.stringify(value)}`,
      text.includes(value),
      `text: ${JSONText(text)}`,
    )
  }

  /** Check that the last turn's text matches a regular expression. */
  textMatches(pattern: RegExp): void {
    const text = this.lastTurn()?.text ?? ''
    this.check(
      `final text matches ${String(pattern)}`,
      pattern.test(text),
      `text: ${JSONText(text)}`,
    )
  }

  /** Check that the last turn's typed output equals a value. */
  outputEquals(expected: unknown): void {
    const output = this.lastTurn()?.output
    this.check(
      'output equals the expected value',
      matchesValue(expected, output),
      `output: ${JSONText(output)}`,
    )
  }

  /** Check that the last turn's typed output parses with a schema, and return it. */
  outputMatches<S>(schema: z.ZodType<S>): S | undefined {
    const output = this.lastTurn()?.output
    const parsed = schema.safeParse(output)
    this.check(
      'output matches the schema',
      parsed.success,
      parsed.success ? undefined : parsed.error.issues.map((issue) => issue.message).join('; '),
    )
    return parsed.success ? parsed.data : undefined
  }

  /** Check that the last turn used at most a number of model steps. */
  stepsUnder(limit: number): void {
    const steps = this.lastTurn()?.spend?.steps
    this.check(
      `used at most ${limit} steps`,
      steps !== undefined && steps <= limit,
      `steps: ${String(steps)}`,
    )
  }

  /** Check that the last turn cost at most a number of dollars. */
  costUnder(usd: number): void {
    const cost = this.lastTurn()?.spend?.costUsd
    this.check(`cost at most $${usd}`, cost !== undefined && cost <= usd, `cost: ${String(cost)}`)
  }

  /** Grade the last turn's text, or another value, with a judge model. */
  async judge(criteria: string, options: JudgeOptions = {}): Promise<JudgeResult> {
    const model = options.model ?? this.judgeModel
    if (model === undefined) {
      throw new Error(
        'This eval has no judge model. Pass `judge` to defineEval, or `model` to t.judge.',
      )
    }
    const turn = this.turns.at(-1)
    const result = await judgeAnswer({
      model,
      criteria,
      input: this.lastInput,
      output: options.on ?? turn?.text ?? turn?.output ?? '',
      ...(options.rubric === undefined ? {} : { rubric: options.rubric }),
      threshold: options.threshold ?? this.judgeThreshold,
    })
    if (options.record !== false) {
      this.check(`judge: ${criteria}`, result.pass, `score ${result.score}: ${result.reason}`)
    }
    return result
  }

  private lastTurn(): TurnResult<T> | undefined {
    return this.turns.at(-1)
  }
}
