export type ToolMatcher = ((input: unknown) => boolean) | object | string | number | boolean | null

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Match an expected value against an actual one: a predicate, a deep subset, or equality. */
export const matchesValue = (expected: unknown, actual: unknown): boolean => {
  if (typeof expected === 'function') return (expected as (input: unknown) => boolean)(actual)
  if (Array.isArray(expected)) {
    return (
      Array.isArray(actual) &&
      actual.length === expected.length &&
      expected.every((item, index) => matchesValue(item, actual[index]))
    )
  }
  if (isRecord(expected)) {
    return (
      isRecord(actual) &&
      Object.entries(expected).every(([key, value]) => matchesValue(value, actual[key]))
    )
  }
  return Object.is(expected, actual)
}

export const JSONText = (value: unknown): string => {
  try {
    return JSON.stringify(value) ?? String(value)
  } catch {
    return String(value)
  }
}
