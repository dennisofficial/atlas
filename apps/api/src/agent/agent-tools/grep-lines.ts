export function windowOf(args: {
  text: string
  offset: number
  limit: number
  clamp: (line: string) => string
  dropTail: boolean
}): { lines: string[]; total: number } {
  const lines: string[] = []
  let total = 0
  let start = 0
  while (start < args.text.length) {
    const newline = args.text.indexOf('\n', start)
    if (newline < 0 && args.dropTail) break
    const end = newline < 0 ? args.text.length : newline
    if (end > start) {
      if (total >= args.offset && lines.length < args.limit) {
        lines.push(args.clamp(args.text.slice(start, end)))
      }
      total++
    }
    start = end + 1
  }
  return { lines, total }
}
