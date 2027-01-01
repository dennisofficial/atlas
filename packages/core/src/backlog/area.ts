const ANY = '*'
const ANY_DEPTH = '**'
const PARENT = '..'

const segmentsOf = (path: string): string[] => {
  const segments: string[] = []
  for (const segment of path.trim().split('/')) {
    if (segment === '' || segment === '.') continue
    if (segment !== PARENT) segments.push(segment)
    else if (segments.at(-1) !== ANY_DEPTH) segments.pop()
  }
  return segments
}

const matcherOf = (segment: string): RegExp =>
  new RegExp(
    `^${segment
      .split(ANY)
      .map((literal) => literal.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
      .join('.*')}$`,
  )

const globsMeet = (left: string, right: string): boolean => {
  const leftHead = left.slice(0, left.indexOf(ANY))
  const rightHead = right.slice(0, right.indexOf(ANY))
  const leftTail = left.slice(left.lastIndexOf(ANY) + 1)
  const rightTail = right.slice(right.lastIndexOf(ANY) + 1)
  const headsMeet = leftHead.startsWith(rightHead) || rightHead.startsWith(leftHead)
  return headsMeet && (leftTail.endsWith(rightTail) || rightTail.endsWith(leftTail))
}

const segmentsMeet = (left: string, right: string): boolean => {
  const leftIsGlob = left.includes(ANY)
  const rightIsGlob = right.includes(ANY)
  if (leftIsGlob && rightIsGlob) return globsMeet(left, right)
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
