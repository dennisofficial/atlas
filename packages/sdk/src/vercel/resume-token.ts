import { PROJECTION_VERSION } from './projector'
import type { UiStreamOptions } from './ui-chunks'

/** An opaque resume token, written on every SSE frame as its `id:`. */
export type ResumeToken = string

export type ParsedResumeToken = {
  /** The chunk position where the frame's message began. */
  position: number
  /** The row cursor of the last row before the message's snapshot. `0` means replay from the start. */
  rowCursor: number
  fingerprint: string
}

const TOKEN_OF = /^a1\.(\d+)\.(\d+)\.([0-9a-f]{1,32})$/

const hash = (text: string): string => {
  let first = 0x811c9dc5
  let second = 0x01000193
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index)
    first = Math.imul(first ^ code, 0x01000193) >>> 0
    second = Math.imul(second ^ code, 0x85ebca6b) >>> 0
  }
  return `${first.toString(16).padStart(8, '0')}${second.toString(16).padStart(8, '0')}`
}

const kindOf = (value: unknown): string => {
  if (value === undefined || value === false) return 'off'
  if (value === true) return 'on'
  return 'fn'
}

/**
 * The projection-relevant options as a short hash. Functions and `redact` cannot be serialized, so
 * their presence is hashed; a consumer that versions its own functions passes `projectionKey`.
 */
export const projectionFingerprintOf = (args: {
  options: UiStreamOptions
  projectionKey?: string | undefined
}): string =>
  hash(
    [
      `v${PROJECTION_VERSION}`,
      `reasoning:${kindOf(args.options.includeReasoning)}`,
      `lanes:${kindOf(args.options.includeOtherLanes)}`,
      `attachments:${kindOf(args.options.includeAttachments)}`,
      `inputs:${kindOf(args.options.includeToolInputs)}`,
      `results:${kindOf(args.options.includeToolResults)}`,
      `users:${kindOf(args.options.includeUserMessages)}`,
      `status:${args.options.status?.status ?? ''}`,
      `redact:${args.options.redact === undefined ? 'off' : 'on'}`,
      `key:${args.projectionKey ?? ''}`,
    ].join('|'),
  )

export const resumeTokenOf = (args: {
  position: number
  rowCursor: number
  fingerprint: string
}): ResumeToken => `a1.${String(args.position)}.${String(args.rowCursor)}.${args.fingerprint}`

/** A token that does not parse is not a resume request; the caller replays from the start. */
export const parseResumeToken = (value: string | undefined): ParsedResumeToken | undefined => {
  if (value === undefined) return undefined
  const match = TOKEN_OF.exec(value.trim())
  if (match === null) return undefined
  const position = Number(match[1])
  const rowCursor = Number(match[2])
  const fingerprint = match[3] ?? ''
  if (!Number.isSafeInteger(position) || position < 0) return undefined
  if (!Number.isSafeInteger(rowCursor) || rowCursor < 0) return undefined
  return { position, rowCursor, fingerprint }
}
