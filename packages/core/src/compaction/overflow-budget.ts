import { TRANSCRIPT_CHARS_PER_TOKEN } from './fit-transcript'

export const TRANSCRIPT_OVERFLOW_ATTEMPTS = 3

export const TRANSCRIPT_OVERFLOW_MARGIN = 0.85

export const TRANSCRIPT_CHARS_PER_TOKEN_FLOOR = 0.5

const MEASURED_TOKENS = /\bGot=(\d+)\b/i
const MEASURED_WINDOW = /\bMax Input Tokens=(\d+)\b/i

export function measuredTokensOf(message: string): number | undefined {
  const found = MEASURED_TOKENS.exec(message)
  const tokens = found?.[1] === undefined ? undefined : Number(found[1])
  return tokens === undefined || !Number.isFinite(tokens) || tokens <= 0 ? undefined : tokens
}

export function measuredWindowTokensOf(message: string): number | undefined {
  const found = MEASURED_WINDOW.exec(message)
  const tokens = found?.[1] === undefined ? undefined : Number(found[1])
  return tokens === undefined || !Number.isFinite(tokens) || tokens <= 0 ? undefined : tokens
}

export function nextCharsPerToken(args: {
  attempt: number
  charsPerToken: number
  requestChars: number
  message: string
}): number | undefined {
  if (args.attempt >= TRANSCRIPT_OVERFLOW_ATTEMPTS) return undefined
  const measured = measuredTokensOf(args.message)
  const halved = args.charsPerToken / 2
  const measuredRatio =
    measured === undefined ? undefined : (args.requestChars / measured) * TRANSCRIPT_OVERFLOW_MARGIN
  const next =
    measuredRatio === undefined || measuredRatio >= args.charsPerToken ? halved : measuredRatio
  return Math.max(next, TRANSCRIPT_CHARS_PER_TOKEN_FLOOR)
}

export const initialCharsPerToken = (): number => TRANSCRIPT_CHARS_PER_TOKEN
