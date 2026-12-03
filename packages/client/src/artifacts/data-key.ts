import { ARTIFACT_DATA_KEY_MAX_CHARS } from '@dltech/atlas-wire/web'

export const EMPTY_DATA_KEY = 'Enter a key.'

export const LONG_DATA_KEY = `Use ${ARTIFACT_DATA_KEY_MAX_CHARS} characters or fewer.`

export const PADDED_DATA_KEY = 'Remove the spaces at the start or the end.'

export function validDataKey(key: string): string | null {
  if (key.trim().length === 0) return EMPTY_DATA_KEY
  if (key.length > ARTIFACT_DATA_KEY_MAX_CHARS) return LONG_DATA_KEY
  if (key !== key.trim()) return PADDED_DATA_KEY
  return null
}
