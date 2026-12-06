const isEmptyRecord = (value: unknown): boolean =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  Object.keys(value).length === 0

export const withoutCacheControl = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(withoutCacheControl)
  if (typeof value !== 'object' || value === null) return value
  const kept = Object.entries(value).flatMap(([key, inner]): [string, unknown][] => {
    if (key === 'cacheControl') return []
    const stripped = withoutCacheControl(inner)
    return isEmptyRecord(stripped) && isEmptyRecord(inner) === false ? [] : [[key, stripped]]
  })
  return Object.fromEntries(kept)
}
