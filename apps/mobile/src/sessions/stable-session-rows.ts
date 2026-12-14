import type { StreamSessionRow } from '@dltech/atlas-protocol'

const sameFieldsOf = (left: unknown, right: unknown): boolean => {
  if (Object.is(left, right)) return true
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false
    return left.every((value, index) => sameFieldsOf(value, right[index]))
  }
  if (left === null || right === null) return false
  if (typeof left !== 'object' || typeof right !== 'object') return false
  const keys = Object.keys(left)
  const other = right as Record<string, unknown>
  if (keys.length !== Object.keys(other).length) return false
  return keys.every(
    (key) =>
      Object.hasOwn(other, key) && sameFieldsOf((left as Record<string, unknown>)[key], other[key]),
  )
}

export const stableSessionRowsOf = ({
  previous,
  next,
}: {
  previous: readonly StreamSessionRow[] | undefined
  next: readonly StreamSessionRow[]
}): readonly StreamSessionRow[] => {
  if (previous === undefined || previous.length !== next.length) return next
  let unchanged = true
  const rows = next.map((row, index) => {
    const held = previous[index]
    if (held !== undefined && sameFieldsOf(held, row)) return held
    unchanged = false
    return row
  })
  return unchanged ? previous : rows
}
