import { PROJECTION_VERSION } from './projector'
import { shortHash } from './row-hash'
import type { UiStreamOptions } from './ui-chunks'

/** An opaque resume token, written on every SSE frame as its `id:`. */
export type ResumeToken = string

export type ParsedResumeToken = {
  /** The chunk position where the frame's message began. */
  position: number
  /** The row cursor of the last row before the message's snapshot. `0` means replay from the start. */
  rowCursor: number
  /** The content hash of the row at `rowCursor`: the store the token was written from. */
  anchorHash: string
  fingerprint: string
}

const TOKEN_OF = /^a2\.(\d+)\.(\d+)\.([0-9a-f]{1,16})\.([0-9a-f]{1,32})$/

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
  shortHash(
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
      ...(args.options.messagePer === 'step' ? ['messages:step'] : []),
      `key:${args.projectionKey ?? ''}`,
    ].join('|'),
  )

export const resumeTokenOf = (args: {
  position: number
  rowCursor: number
  anchorHash: string
  fingerprint: string
}): ResumeToken =>
  `a2.${String(args.position)}.${String(args.rowCursor)}.${args.anchorHash}.${args.fingerprint}`

/** A token that does not parse is not a resume request; the caller replays from the start. */
export const parseResumeToken = (value: string | undefined): ParsedResumeToken | undefined => {
  if (value === undefined) return undefined
  const match = TOKEN_OF.exec(value.trim())
  if (match === null) return undefined
  const position = Number(match[1])
  const rowCursor = Number(match[2])
  const anchorHash = match[3] ?? ''
  const fingerprint = match[4] ?? ''
  if (!Number.isSafeInteger(position) || position < 0) return undefined
  if (!Number.isSafeInteger(rowCursor) || rowCursor < 0) return undefined
  return { position, rowCursor, anchorHash, fingerprint }
}
