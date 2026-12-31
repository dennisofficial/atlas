const UNSAFE_CHARACTERS = /[\p{Cc}/\\:*?"<>|]+/gu
const EXTENSION_SUFFIX = /\.[A-Za-z0-9]{1,10}$/
const MAX_NAME_BYTES = 200
const FALLBACK_NAME = 'file'

const byteLengthOf = (text: string): number => new TextEncoder().encode(text).length

const clippedNameOf = (name: string): string => {
  if (byteLengthOf(name) <= MAX_NAME_BYTES) return name
  const suffix = EXTENSION_SUFFIX.exec(name)?.[0] ?? ''
  const stem = [...name.slice(0, name.length - suffix.length)]
  while (byteLengthOf(`${stem.join('')}${suffix}`) > MAX_NAME_BYTES) stem.pop()
  return `${stem.join('')}${suffix}`
}

export const savedFileNameOf = (name: string): string => {
  const safe = name.replace(UNSAFE_CHARACTERS, '_').trim()
  if (safe === '' || /^\.+$/.test(safe)) return FALLBACK_NAME
  return clippedNameOf(safe)
}

export const saveFailureReasonOf = (error: unknown): string =>
  error instanceof Error && error.message.trim() !== '' ? error.message : 'Try again.'
