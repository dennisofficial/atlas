const ANY = '*'
const ANY_DEPTH = '**'

const segmentsOf = (path: string): string[] =>
  path
    .trim()
    .split('/')
    .filter((segment) => segment !== '' && segment !== '.')

const matcherOf = (segment: string): RegExp =>
  new RegExp(
    `^${segment
      .split(ANY)
      .map((literal) => literal.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
      .join('.*')}$`,
  )

const segmentsMeet = (left: string, right: string): boolean => {
  const leftIsGlob = left.includes(ANY)
  const rightIsGlob = right.includes(ANY)
  if (leftIsGlob && rightIsGlob) return true
  if (leftIsGlob) return matcherOf(left).test(right)
  if (rightIsGlob) return matcherOf(right).test(left)
  return left === right
}

export const pathsOverlap = (args: { left: string; right: string }): boolean => {
  const left = segmentsOf(args.left)
  const right = segmentsOf(args.right)
  const shared = Math.min(left.length, right.length)
  for (let index = 0; index < shared; index += 1) {
    const from = left[index] ?? ''
    const to = right[index] ?? ''
    if (from === ANY_DEPTH || to === ANY_DEPTH) return true
    if (!segmentsMeet(from, to)) return false
  }
  return true
}

export const overlappingPathOf = (args: {
  area: readonly string[]
  claimed: readonly string[]
}): string | undefined =>
  args.area.find((left) => args.claimed.some((right) => pathsOverlap({ left, right })))

export const normalizedArea = (area: readonly string[]): string[] => [
  ...new Set(area.map((path) => segmentsOf(path).join('/') || ANY_DEPTH)),
]
