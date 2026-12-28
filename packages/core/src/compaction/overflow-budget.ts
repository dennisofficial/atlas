export const TRANSCRIPT_OVERFLOW_ATTEMPTS = 3

export const TRANSCRIPT_OVERFLOW_MARGIN = 0.85

export const TRANSCRIPT_CHARS_PER_TOKEN_FLOOR = 0.5

const MEASURED_TOKENS = [
  /\bGot=(\d+)\b/i,
  /\bprompt is too long: (\d+) tokens\b/i,
  /\bexceed context limit: (\d+)\b/i,
  /\bresulted in (\d+) tokens\b/i,
]

const MEASURED_WINDOW = [
  /\bMax Input Tokens=(\d+)\b/i,
  /\btokens > (\d+) maximum\b/i,
  /\bexceed context limit: \d+ \+ \d+ > (\d+)\b/i,
  /\bmaximum context length is (\d+) tokens\b/i,
]

const firstCountOf = (args: {
  message: string
  patterns: readonly RegExp[]
}): number | undefined => {
  for (const pattern of args.patterns) {
    const tokens = Number(pattern.exec(args.message)?.[1])
    if (Number.isFinite(tokens) && tokens > 0) return tokens
  }
  return undefined
}

export const measuredTokensOf = (message: string): number | undefined =>
  firstCountOf({ message, patterns: MEASURED_TOKENS })

export const measuredWindowTokensOf = (message: string): number | undefined =>
  firstCountOf({ message, patterns: MEASURED_WINDOW })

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
