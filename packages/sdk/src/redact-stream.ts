import { noRedaction, type Redact, type RedactKind } from './redact'

const TOKEN_CHAR = /[A-Za-z0-9._~+/=:%-]/

const MAX_HOLD_CHARS = 8192

const MAX_KEYS = 512

const LEAD_IN = 'bearer'

const BEGIN_MARKER = '-----BEGIN '

type Held = { buffer: string; kind: RedactKind; toolName: string | undefined }

export type RedactStreamData = Array<[string, Held]>

export type RedactStream = {
  /** Redact one delta and return the part that is safe to show now. A trailing partial token is held. */
  push(args: { key: string; kind: RedactKind; text: string; toolName?: string | undefined }): string
  /** Release what is held for one key. Call it at a block end. */
  flush(key: string): string
  /** The held buffers as plain JSON, for a projector snapshot. */
  snapshot?(): RedactStreamData | undefined
  restore?(data: RedactStreamData | undefined): void
}

const isToken = (char: string): boolean => TOKEN_CHAR.test(char)

const openPrivateKey = (buffer: string): boolean => {
  const at = buffer.lastIndexOf(BEGIN_MARKER)
  if (at === -1) return false
  const tail = buffer.slice(at)
  return (
    /^-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(tail) &&
    !/-----END [A-Z ]*PRIVATE KEY-----/.test(tail)
  )
}

const partialMarker = (buffer: string): number | undefined => {
  const at = buffer.lastIndexOf('-----')
  if (at === -1) return undefined
  const tail = buffer.slice(at)
  if (BEGIN_MARKER.startsWith(tail) || /^-----BEGIN [A-Z ]*$/.test(tail)) return at
  return undefined
}

/**
 * The index to release up to. Everything in front of it can be redacted on its own; the rest is a
 * trailing token that a later delta may complete.
 */
export const safeSplit = (buffer: string): number => {
  let start = buffer.length
  while (start > 0) {
    const char = buffer[start - 1]
    if (char === undefined || !isToken(char)) break
    start -= 1
  }
  if (start > 0 && openPrivateKey(buffer)) start = 0
  const marker = partialMarker(buffer)
  if (marker !== undefined) start = Math.min(start, marker)
  if (start !== 0) {
    if (start === buffer.length) return start
    const before = buffer.slice(0, start - 1)
    const match = /([A-Za-z]+)[^A-Za-z]*$/.exec(before)
    if (match?.[1]?.toLowerCase() === LEAD_IN) return match.index
    return start
  }
  return buffer.length > MAX_HOLD_CHARS ? buffer.length : 0
}

const contextOf = (held: Held): { kind: RedactKind; toolName?: string | undefined } =>
  held.kind === 'tool-input' || held.kind === 'tool-output'
    ? { kind: held.kind, ...(held.toolName === undefined ? {} : { toolName: held.toolName }) }
    : { kind: held.kind }

const redactedTextOf = (redact: Redact, held: Held, text: string): string => {
  if (text === '') return ''
  const redacted = redact(text, contextOf(held))
  return typeof redacted === 'string' ? redacted : text
}

/** A redactor that keeps the last partial token back, so a secret split across deltas still matches. */
export const redactStreamOf = (redact: Redact): RedactStream => {
  const held = new Map<string, Held>()

  const forgetOldest = (): void => {
    const oldest = held.keys().next().value
    if (oldest !== undefined) held.delete(oldest)
  }

  return {
    push(args) {
      const previous = held.get(args.key)
      const entry: Held = {
        buffer: (previous?.buffer ?? '') + args.text,
        kind: args.kind,
        toolName: args.toolName ?? previous?.toolName,
      }
      if (previous === undefined && held.size >= MAX_KEYS) forgetOldest()
      held.set(args.key, entry)
      const split = safeSplit(entry.buffer)
      const head = entry.buffer.slice(0, split)
      entry.buffer = entry.buffer.slice(split)
      return redactedTextOf(redact, entry, head)
    },
    flush(key) {
      const entry = held.get(key)
      if (entry === undefined) return ''
      held.delete(key)
      return redactedTextOf(redact, entry, entry.buffer)
    },
    snapshot: () => [...held.entries()].map(([key, entry]) => [key, { ...entry }]),
    restore(data) {
      held.clear()
      for (const [key, entry] of data ?? []) held.set(key, { ...entry })
    },
  }
}

const passThrough: RedactStream = {
  push: (args) => args.text,
  flush: () => '',
}

/** The stream redactor for a policy: pass every delta straight through when nothing is redacted. */
export const textStreamOf = (redact: Redact | undefined): RedactStream =>
  redact === undefined || redact === noRedaction ? passThrough : redactStreamOf(redact)
