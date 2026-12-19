import type { LanguageModelV4 } from '@ai-sdk/provider'
import { gateway, generateText } from 'ai'

export type JudgeModel = LanguageModelV4 | string

export type JudgeResult = {
  /** The model's grade, from 0 to 1. */
  score: number
  /** Whether the score reached the threshold. */
  pass: boolean
  /** The model's one-sentence reason for the score. */
  reason: string
}

export type JudgeRequest = {
  model: JudgeModel
  criteria: string
  input: unknown
  output: unknown
  /** Extra grading instructions placed before the criteria. */
  rubric?: string | undefined
  /** The score the grade must reach. Defaults to `0.5`. */
  threshold?: number | undefined
}

const INSTRUCTIONS = [
  'You grade an AI agent answer against criteria.',
  'Score it from 0 to 1: 0 fails every criterion, 1 fully meets all of them.',
  'Reply with JSON only: {"score": <number from 0 to 1>, "reason": "<one sentence>"}.',
].join(' ')

const asText = (value: unknown): string =>
  typeof value === 'string' ? value : (JSON.stringify(value) ?? String(value))

const promptOf = (request: JudgeRequest): string =>
  [
    INSTRUCTIONS,
    `User request:\n${asText(request.input)}`,
    `Agent answer:\n${asText(request.output)}`,
    ...(request.rubric === undefined ? [] : [`Rubric:\n${request.rubric}`]),
    `Criteria:\n${request.criteria}`,
  ].join('\n\n')

const unfenced = (text: string): string => text.replace(/^```[a-z]*\s*|\s*```$/g, '').trim()

const scoreOf = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1
    ? value
    : undefined

const bareNumber = /^-?\d+(?:\.\d+)?$/

const objectScore = (body: string): { score: number; reason: string } | undefined => {
  const start = body.indexOf('{')
  const end = body.lastIndexOf('}')
  if (start < 0 || end <= start) return undefined
  try {
    const parsed: unknown = JSON.parse(body.slice(start, end + 1))
    if (typeof parsed !== 'object' || parsed === null || !('score' in parsed)) return undefined
    const score = scoreOf(parsed.score)
    if (score === undefined) return undefined
    const reason = 'reason' in parsed && typeof parsed.reason === 'string' ? parsed.reason : ''
    return { score, reason }
  } catch {
    return undefined
  }
}

export const scoreFromText = (text: string): { score: number; reason: string } | undefined => {
  const body = unfenced(text)
  const scored = objectScore(body)
  if (scored !== undefined) return scored
  if (!bareNumber.test(body)) return undefined
  const score = scoreOf(Number(body))
  return score === undefined ? undefined : { score, reason: '' }
}

/** Ask a judge model to grade one answer against a rubric. It makes one model call. */
export const judgeAnswer = async (request: JudgeRequest): Promise<JudgeResult> => {
  const model = typeof request.model === 'string' ? gateway(request.model) : request.model
  const result = await generateText({ model, prompt: promptOf(request) })
  const parsed = scoreFromText(result.text)
  if (parsed === undefined) {
    throw new Error(`the judge did not answer with a score: ${result.text}`)
  }
  const threshold = request.threshold ?? 0.5
  return { ...parsed, pass: parsed.score >= threshold }
}
