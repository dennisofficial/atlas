import { z } from 'zod'

import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  type CallId,
  type Event,
  type EventDraft,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'

import type { TurnEndingCall } from '@dltech/atlas-agent'
import { SdkOutputError } from './errors'

export const FINAL_ANSWER_TOOL_NAME = 'final_answer'

export const FINAL_ANSWER_DESCRIPTION = [
  'Give the result of the turn.',
  'Call this once the work is finished, with the final result as its input.',
  'The turn ends when this call succeeds, so do not write the result as a reply.',
].join(' ')

const PROMPT = [
  `End every turn by calling the ${FINAL_ANSWER_TOOL_NAME} tool with the result.`,
  `Its input must match the declared output shape. Do not write the result as prose.`,
].join(' ')

const PROMPT_NUDGE = [
  `The turn ended without a valid ${FINAL_ANSWER_TOOL_NAME} call.`,
  `Call ${FINAL_ANSWER_TOOL_NAME} with the final result before you finish.`,
].join(' ')

export const issuesOf = (error: z.ZodError): readonly string[] =>
  error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)

export type OutputResult<T> = { ok: true; output: T } | { ok: false; issues: readonly string[] }

const lastPromptIndex = (events: readonly Event[]): number =>
  events.findLastIndex((event) => event.type === 'user-said' || event.type === 'nudge')

type AnswerEvent = Extract<Event, { type: 'tool-result' }>

const answerEventOf = (events: readonly Event[]): AnswerEvent | undefined => {
  const from = lastPromptIndex(events)
  for (let index = events.length - 1; index > from; index -= 1) {
    const event = events[index]
    if (event === undefined || event.type !== 'tool-result') continue
    if (event.name !== FINAL_ANSWER_TOOL_NAME || event.error !== undefined) continue
    return event
  }
  return undefined
}

/** The turn's validated result, read from the finish call it recorded. */
export const outputOfEvents = <T>(args: {
  events: readonly Event[]
  schema: z.ZodType<T>
}): OutputResult<T> => {
  const answer = answerEventOf(args.events)
  if (answer === undefined) {
    return { ok: false, issues: [`the turn ended without calling ${FINAL_ANSWER_TOOL_NAME}`] }
  }
  const checked = args.schema.safeParse(answer.output)
  if (!checked.success) return { ok: false, issues: issuesOf(checked.error) }
  return { ok: true, output: answer.output as T }
}

export const validateOutput = <T>(args: {
  schema: z.ZodType<T>
  value: unknown
}): OutputResult<T> => {
  const checked = args.schema.safeParse(args.value)
  if (!checked.success) return { ok: false, issues: issuesOf(checked.error) }
  return { ok: true, output: args.value as T }
}

export type OutputRejection = string | undefined

export type OutputValidator<T> = (value: T) => OutputRejection | Promise<OutputRejection>

class FinalAnswerTool<T> extends SchemaTool<z.ZodType<T>> {
  readonly name = FINAL_ANSWER_TOOL_NAME
  readonly description = FINAL_ANSWER_DESCRIPTION
  readonly effect = EToolEffect.Read
  override readonly pathFields = TAKES_NO_PATHS

  constructor(
    readonly inputSchema: z.ZodType<T>,
    private readonly validate: OutputValidator<T> | undefined,
  ) {
    super()
  }

  protected override async run(args: ToolRun<z.ZodType<T>>): Promise<ToolOutcome> {
    const rejection = await this.validate?.(args.input)
    if (rejection !== undefined) return { ok: false, reason: rejection }
    return { ok: true, output: args.input, modelText: 'Result received.' }
  }
}

export type ResultGateOptions<T> = {
  schema: z.ZodType<T>
  retries: number
  validate?: OutputValidator<T> | undefined
}

/** Holds the finish tool, its prompt line and the re-prompts of a turn that ends without it. */
export class ResultGate<T> {
  private readonly rejected = new Set<CallId>()
  private nudges = 0

  constructor(private readonly options: ResultGateOptions<T>) {}

  tool(): FinalAnswerTool<T> {
    return new FinalAnswerTool(this.options.schema, this.options.validate)
  }

  prompt(prompt: string | undefined): string {
    return prompt === undefined || prompt.trim() === '' ? PROMPT : `${prompt}\n\n${PROMPT}`
  }

  reset(): void {
    this.rejected.clear()
    this.nudges = 0
  }

  endsTurn(call: TurnEndingCall): boolean {
    if (call.name !== FINAL_ANSWER_TOOL_NAME) return false
    if (call.ok) return true
    this.rejected.add(call.callId)
    return this.rejected.size + this.nudges > this.options.retries
  }

  resultOf(events: readonly Event[]): OutputResult<T> {
    return outputOfEvents({ events, schema: this.options.schema })
  }

  output(events: readonly Event[]): T {
    const result = this.resultOf(events)
    if (result.ok) return result.output
    throw new SdkOutputError({ issues: result.issues })
  }

  /** A nudge that asks again for the finish call, or nothing once the retries are spent. */
  followUp(events: readonly Event[]): readonly EventDraft[] | undefined {
    const result = this.resultOf(events)
    if (result.ok) return undefined
    if (this.rejected.size + this.nudges >= this.options.retries) return undefined
    this.nudges += 1
    return [
      { type: 'nudge', lifetimeSteps: 1, text: `${PROMPT_NUDGE} ${result.issues.join('; ')}` },
    ]
  }
}
