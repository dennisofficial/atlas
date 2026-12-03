import type { JsonValue } from '@dltech/atlas-core'
import { ARTIFACT_DATA_VALUE_MAX_BYTES } from '@dltech/atlas-wire/web'
import { dataSizeLabel } from './data-size'

export type DataDraft = { ok: true; value: JsonValue } | { ok: false; error: string }

export const EMPTY_DATA_DRAFT = 'Enter a JSON value.'

export const INVALID_DATA_DRAFT = 'This is not valid JSON.'

export const OVERSIZE_DATA_DRAFT = `Use no more than ${dataSizeLabel(ARTIFACT_DATA_VALUE_MAX_BYTES)}.`

export function formatDataValue(value: JsonValue): string {
  return JSON.stringify(value, null, 2)
}

export function parseDataDraft(text: string): DataDraft {
  if (text.trim().length === 0) return { ok: false, error: EMPTY_DATA_DRAFT }
  if (new TextEncoder().encode(text).byteLength > ARTIFACT_DATA_VALUE_MAX_BYTES) {
    return { ok: false, error: OVERSIZE_DATA_DRAFT }
  }
  try {
    return { ok: true, value: JSON.parse(text) as JsonValue }
  } catch {
    return { ok: false, error: INVALID_DATA_DRAFT }
  }
}
