import { canonicalJson } from '@dltech/atlas-core'

/** A short, stable hash of a string: the FNV pair the fingerprint and the row identity use. */
export const shortHash = (text: string): string => {
  let first = 0x811c9dc5
  let second = 0x01000193
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index)
    first = Math.imul(first ^ code, 0x01000193) >>> 0
    second = Math.imul(second ^ code, 0x85ebca6b) >>> 0
  }
  return `${first.toString(16).padStart(8, '0')}${second.toString(16).padStart(8, '0')}`
}

const canonical = (value: unknown): string => {
  try {
    return canonicalJson(value)
  } catch {
    return JSON.stringify(value) ?? ''
  }
}

/** A short content hash of a stored row: the identity a resume token carries for its store. */
export const rowHashOf = (row: unknown): string =>
  shortHash(row === undefined ? '' : canonical(row))
