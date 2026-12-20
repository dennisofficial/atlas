import type { ProtocolConstants } from './redact-constants'

export type RedactKind = 'text' | 'reasoning' | 'tool-input' | 'tool-output'

export type RedactContext = {
  kind: RedactKind
  toolName?: string | undefined
}

/** Rewrites one value before it reaches the store, the UI or the wire. Return it unchanged to keep it. */
export type Redact = (value: unknown, context: RedactContext) => unknown

export const noRedaction: Redact = (value) => value

/** Run one string through a redactor as `text`, keeping it when the redactor returns a non-string. */
export const redactText = (redact: Redact, text: string): string => {
  const redacted = redact(text, { kind: 'text' })
  return typeof redacted === 'string' ? redacted : text
}

const isPlainRecord = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

export type RedactValueOptions = {
  redact: Redact
  value: unknown
  kind: RedactKind
  toolName?: string | undefined
  /** Field names never handed to the redactor, such as an id the SDK owns. Kept at any depth. */
  skipKeys?: ReadonlySet<string> | undefined
  /** Fixed field values that are never handed to the redactor, matched by the value itself. */
  constants?: ProtocolConstants | undefined
}

const keeps = (args: RedactValueOptions, key: string, value: unknown): boolean =>
  args.skipKeys?.has(key) === true || args.constants?.get(key)?.has(value) === true

/**
 * Run every string inside a value through a redactor, keeping its shape and its other values. A
 * skipped key and a matching fixed value keep theirs, so an id and a discriminator never change.
 */
export const redactValue = (args: RedactValueOptions): unknown => {
  const walk = (value: unknown, depth: number): unknown => {
    if (typeof value === 'string') {
      const redacted = args.redact(value, { kind: args.kind, toolName: args.toolName })
      return typeof redacted === 'string' ? redacted : value
    }
    if (value === null || typeof value !== 'object') return value
    if (depth >= 32) return '[truncated]'
    if (Array.isArray(value)) return value.map((item) => walk(item, depth + 1))
    if (!isPlainRecord(value)) return value
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        keeps(args, key, item) ? item : walk(item, depth + 1),
      ]),
    )
  }
  return walk(args.value, 0)
}

export type SecretPattern = { pattern: RegExp; replacement: string }

/** Credential shapes that appear in commands and tool output, whether or not you know the value. */
const pattern = (source: RegExp, replacement = '[redacted]'): SecretPattern => ({
  pattern: source,
  replacement,
})

export const SECRET_PATTERNS: readonly SecretPattern[] = [
  pattern(/gh[pousr]_[A-Za-z0-9]{20,}/g),
  pattern(/github_pat_[A-Za-z0-9_]{20,}/g),
  pattern(/\bAKIA[0-9A-Z]{16}\b/g),
  pattern(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g),
  pattern(/\bBearer\s+[A-Za-z0-9._~+/=-]{20,}/gi, 'Bearer [redacted]'),
  pattern(/\bsk-[A-Za-z0-9_-]{20,}\b/g),
  pattern(/\bAIza[0-9A-Za-z_-]{35}\b/g),
  pattern(/:\/\/[^/\s:@]+:[^/\s@]+@/g, '://[redacted]@'),
  pattern(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g),
]

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const GLOBAL_MIN_LENGTH = 8

const NUMERIC_MIN_LENGTH = 12

const isNumeric = (value: string): boolean => /^[0-9]+$/.test(value)

const literalOf = (secret: string): RegExp => {
  const escaped = escapeRegExp(secret)
  const source =
    secret.length >= GLOBAL_MIN_LENGTH ? escaped : `(?<![A-Za-z0-9_])${escaped}(?![A-Za-z0-9_])`
  return new RegExp(source, 'g')
}

const variantsOf = (secret: string): string[] => {
  const trimmed = secret.trim()
  if (trimmed === '') return []
  return trimmed === secret ? [secret] : [secret, trimmed]
}

export type RedactSecretsOptions = {
  /** The exact values you know are secret, such as the tokens in your environment. */
  values?: readonly string[] | undefined
  /** Extra patterns, applied after the built-in credential shapes. */
  patterns?: readonly SecretPattern[] | undefined
  placeholder?: string | undefined
}

/**
 * A redactor that rewrites every string inside a value: the exact secrets you name and the common
 * credential shapes. Use it in `createAgent({ redact })` and in `toUIMessageStream({ redact })`.
 */
export const redactSecrets = (options: RedactSecretsOptions = {}): Redact => {
  const placeholder = options.placeholder ?? '[redacted]'
  const literals = [...new Set((options.values ?? []).flatMap(variantsOf))]
    .filter((secret) => !isNumeric(secret) || secret.length >= NUMERIC_MIN_LENGTH)
    .sort((a, b) => b.length - a.length)
    .map(literalOf)
  const patterns = [...SECRET_PATTERNS, ...(options.patterns ?? [])]

  const text = (input: string): string => {
    let output = input
    for (const literal of literals) output = output.replace(literal, placeholder)
    for (const entry of patterns) output = output.replace(entry.pattern, entry.replacement)
    return output
  }

  const value = (input: unknown, depth = 0): unknown => {
    if (typeof input === 'string') return text(input)
    if (input === null || typeof input !== 'object') return input
    if (depth >= 32) return '[truncated]'
    if (Array.isArray(input)) return input.map((entry) => value(entry, depth + 1))
    if (!isPlainRecord(input)) return input
    const out: Record<string, unknown> = {}
    for (const [key, entry] of Object.entries(input)) out[key] = value(entry, depth + 1)
    return out
  }

  return (input) => value(input)
}

/** A convenience for the common case: a redactor for a list of secrets. */
export const redactValues = (values: readonly string[]): Redact => redactSecrets({ values })
