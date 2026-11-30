export const rngOf = (seed: number): (() => number) => {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = state
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

const WORDS = [
  'build',
  'cache',
  'diff',
  'error',
  'file',
  'git',
  'host',
  'index',
  'json',
  'kernel',
  'lint',
  'merge',
  'node',
  'output',
  'patch',
  'query',
  'route',
  'stack',
  'test',
  'type',
]

export const fillerOf = (args: { bytes: number; seed: number }): string => {
  if (args.bytes <= 0) return ''
  const rand = rngOf(args.seed)
  const parts: string[] = []
  let size = 0
  while (size < args.bytes) {
    const word = WORDS[Math.floor(rand() * WORDS.length)] ?? 'build'
    parts.push(word)
    size += word.length + 1
  }
  return parts.join(' ').slice(0, args.bytes)
}
