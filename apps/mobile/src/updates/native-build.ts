export const TESTFLIGHT_APP_URL = 'itms-beta://beta.itunes.apple.com/v1/app/6830310759'
export const TESTFLIGHT_FALLBACK_URL = 'https://testflight.apple.com/join/TbnspTgf'

const NUMERIC_VERSION = /^\d+(\.\d+)*$/

const segmentsOf = (value: string | null): number[] | null => {
  if (value === null) return null
  const trimmed = value.trim()
  if (!NUMERIC_VERSION.test(trimmed)) return null
  return trimmed.split('.').map(Number)
}

export const isNativeBuildBehind = ({
  installed,
  latest,
}: {
  installed: string | null
  latest: string | null
}): boolean => {
  const mine = segmentsOf(installed)
  const theirs = segmentsOf(latest)
  if (mine === null || theirs === null) return false
  const length = Math.max(mine.length, theirs.length)
  for (let index = 0; index < length; index += 1) {
    const left = mine[index] ?? 0
    const right = theirs[index] ?? 0
    if (left !== right) return left < right
  }
  return false
}
