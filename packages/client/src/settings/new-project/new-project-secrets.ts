import { ENV_NAME_PATTERN } from '@dltech/atlas-wire/web'

import type { SecretPair } from '../access/secrets'

export const SECRET_NAME_FORMAT_MESSAGE =
  'Use letters, digits, and underscores for names, not starting with a digit (maximum 200 characters).'

export function projectSecretsErrorOf(pairs: readonly SecretPair[]): string | null {
  const seen = new Set<string>()
  for (const pair of pairs) {
    if (!ENV_NAME_PATTERN.test(pair.name)) return SECRET_NAME_FORMAT_MESSAGE
    if (seen.has(pair.name)) return `Duplicate name: ${pair.name}. Remove or rename it.`
    if (pair.value === '') return `Enter a value for ${pair.name}.`
    seen.add(pair.name)
  }
  return null
}
