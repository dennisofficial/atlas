import { EAuthProvider } from '../credentials/account'

export const MAX_IDENTIFIER_CHARS = 80

export const QUOTA_IDENTIFIERS: ReadonlySet<string> = new Set([
  'insufficient_quota',
  'billing_hard_limit_reached',
  'payment_required',
])

export const AUTH_IDENTIFIERS: ReadonlySet<string> = new Set([
  'invalid_api_key',
  'authentication_error',
  'authentication',
  'invalid_authentication',
])

export const MODEL_DENIED_IDENTIFIERS: ReadonlySet<string> = new Set([
  'permission_error',
  'model_not_found',
  'not_found_error',
])

export const CONTEXT_OVERFLOW_IDENTIFIERS: ReadonlySet<string> = new Set([
  'context_length_exceeded',
])

// LiteLLM behind the AI gateway reports a request longer than the window as
// litellm.ContextWindowExceededError on a 400, with no machine-readable code (observed 2026-12-28).
// Anthropic sends a plain invalid_request_error whose only sign is the message:
// "prompt is too long: N tokens > M maximum" or "input length and `max_tokens` exceed context limit".
const CONTEXT_OVERFLOW_MESSAGES = [
  /\bContextWindowExceededError\b/i,
  /\bcontext\s+window\s+exceeded\b/i,
  /\bmaximum\s+context\s+length\s+is\b/i,
  /\bprompt\s+is\s+too\s+long\b/i,
  /\bexceeds?\s+(?:the\s+)?context\s+(?:window|limit)\b/i,
]

export const OVERLOADED_IDENTIFIERS: ReadonlySet<string> = new Set([
  'overloaded_error',
  'overloaded',
])

export const UPSTREAM_FAILURE_IDENTIFIERS: ReadonlySet<string> = new Set([
  'upstream_error',
  'server_error',
  'internal_server_error',
  'service_unavailable',
])

export const GENERIC_INVALID_REQUEST_IDENTIFIERS: ReadonlySet<string> = new Set([
  'invalid_request_error',
  'invalid_request',
])

const UPSTREAM_FAILURE_MESSAGE =
  'the upstream provider returned an error while processing this request.'

const MISSING_AUTH_HEADER =
  /\b(?:missing|no)\s+(?:an?\s+)?(?:authentication|authorization)\s+header\b/i

const MONTHLY_LIMIT_CLAUSE = /\bmonthly\s+spend(?:ing)?\s+limit\b/i
const LIMIT_STATE_VERB = /\b(?:exceeded|reached|would\s+exceed|will\s+exceed)\b/i
const NEGATION = /\b(?:not|never|no\s+longer)\b|n't\b/i
const SENTENCE_BREAK = /[.!?\n]+/

const MONTHLY_SPEND_STATUSES: ReadonlySet<number> = new Set([429, 400])
const MONTHLY_SPEND_PROVIDER_TYPE = 'rate_limit_error'

export function normalizedIdentifier(value: string | undefined): string | undefined {
  const trimmed = value?.trim().toLowerCase().slice(0, MAX_IDENTIFIER_CHARS)
  return trimmed === undefined || trimmed === '' ? undefined : trimmed
}

export const namesIdentifier = (args: {
  set: ReadonlySet<string>
  identifiers: readonly (string | undefined)[]
}): boolean =>
  args.identifiers.some((identifier) => identifier !== undefined && args.set.has(identifier))

export const saysContextOverflow = (providerMessage: string | undefined): boolean =>
  providerMessage !== undefined &&
  CONTEXT_OVERFLOW_MESSAGES.some((pattern) => pattern.test(providerMessage))

export const saysMissingAuthHeader = (providerMessage: string | undefined): boolean =>
  providerMessage !== undefined && MISSING_AUTH_HEADER.test(providerMessage)

export const isUpstreamFailureMessage = (providerMessage: string | undefined): boolean =>
  providerMessage?.trim().toLowerCase() === UPSTREAM_FAILURE_MESSAGE

// OpenAI and Anthropic report a file they could not fetch only as prose on a 400 or in the stream (observed 2026-12-15 to 2026-12-20).
const MEDIA_DOWNLOAD_FAILURES = [
  /\bunable to download content from the provided url before the timeout\b/i,
  /\bunable to download the file\b/i,
  /\btimed out while trying to download the file\b/i,
]
const FILE_DOWNLOAD_ERROR =
  /\berror while downloading file\b(?:\.?\s+upstream status code:\s*(\d{3}))?/i
const PASSING_UPSTREAM_STATUS = /^(?:408|429|5\d\d)$/

export function isPassingMediaDownloadFailure(providerMessage: string | undefined): boolean {
  if (providerMessage === undefined) return false
  if (MEDIA_DOWNLOAD_FAILURES.some((pattern) => pattern.test(providerMessage))) return true
  const found = FILE_DOWNLOAD_ERROR.exec(providerMessage)
  if (found === null) return false
  return found[1] === undefined || PASSING_UPSTREAM_STATUS.test(found[1])
}

// Anthropic reports the hard monthly spend cap only as prose on a 429 or 400 (observed 2026-11-01, no machine-readable code).
export function isMonthlySpendLimit(args: {
  providerId: string | undefined
  providerType: string | undefined
  statusCode: number | undefined
  providerMessage: string | undefined
}): boolean {
  const { providerMessage, statusCode } = args
  if (providerMessage === undefined || statusCode === undefined) return false
  if (args.providerId?.toLowerCase() !== EAuthProvider.Anthropic) return false
  if (args.providerType !== MONTHLY_SPEND_PROVIDER_TYPE) return false
  if (!MONTHLY_SPEND_STATUSES.has(statusCode)) return false
  return providerMessage
    .split(SENTENCE_BREAK)
    .some(
      (clause) =>
        MONTHLY_LIMIT_CLAUSE.test(clause) &&
        LIMIT_STATE_VERB.test(clause) &&
        !NEGATION.test(clause),
    )
}
