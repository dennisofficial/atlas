const SECONDS = 1_000
const DELTA_SECONDS = /^\d+(?:\.\d+)?$/
const EPOCH_SECONDS = /^\d+$/
const HTTP_DATE = /^[A-Za-z]{3,9},?\s/

const ANTHROPIC_UNIFIED_STATUS = 'anthropic-ratelimit-unified-status'
const ANTHROPIC_UNIFIED_RESET = 'anthropic-ratelimit-unified-reset'
const ANTHROPIC_REJECTED = 'rejected'

const headerOf = (args: {
  headers: Readonly<Record<string, string>> | undefined
  name: string
}): string | undefined => {
  if (args.headers === undefined) return undefined
  const found = Object.keys(args.headers).find((key) => key.toLowerCase() === args.name)
  return found === undefined ? undefined : args.headers[found]?.trim()
}

const instantOf = (ms: number): string | undefined => {
  const date = new Date(ms)
  return Number.isFinite(date.getTime()) ? date.toISOString() : undefined
}

export function retryAtOf(args: {
  headers: Readonly<Record<string, string>> | undefined
  nowMs: number
}): string | undefined {
  const value = headerOf({ headers: args.headers, name: 'retry-after' })
  if (value === undefined || value === '') return undefined

  if (DELTA_SECONDS.test(value)) return instantOf(args.nowMs + Number(value) * SECONDS)
  if (!HTTP_DATE.test(value)) return undefined

  const notBefore = Date.parse(value)
  return Number.isFinite(notBefore) ? instantOf(notBefore) : undefined
}

// A Claude plan window that is used up answers 429 with unified-status rejected and a unix reset;
// both headers are absent on ordinary cooldown 429s.
// https://github.com/anthropics/claude-code/issues/12829
// https://github.com/router-for-me/CLIProxyAPI/issues/4874
export function anthropicUsageLimitOf(args: {
  headers: Readonly<Record<string, string>> | undefined
  nowMs: number
}): { resetAt: string | undefined } | undefined {
  const status = headerOf({ headers: args.headers, name: ANTHROPIC_UNIFIED_STATUS })
  if (status?.toLowerCase() !== ANTHROPIC_REJECTED) return undefined

  const reset = headerOf({ headers: args.headers, name: ANTHROPIC_UNIFIED_RESET })
  const fromReset =
    reset !== undefined && EPOCH_SECONDS.test(reset)
      ? instantOf(Number(reset) * SECONDS)
      : undefined
  return { resetAt: fromReset ?? retryAtOf({ headers: args.headers, nowMs: args.nowMs }) }
}
