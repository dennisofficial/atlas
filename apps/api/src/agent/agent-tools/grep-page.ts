const MAXIMUM_LINE_LENGTH = 500

export const clampLine = (line: string): string =>
  line.length <= MAXIMUM_LINE_LENGTH ? line : line.slice(0, MAXIMUM_LINE_LENGTH)

function matchedPathIn({
  line,
  searchPath,
}: {
  line: string
  searchPath: string
}): string | undefined {
  if (!line.startsWith(searchPath)) return undefined

  const separator = line.indexOf(':', searchPath.length)
  return separator === -1 ? undefined : line.slice(0, separator)
}

export function pathsShownIn({
  window,
  searchPath,
}: {
  window: readonly string[]
  searchPath: string
}): string[] {
  const shown = new Set<string>()

  for (const line of window) {
    const path = matchedPathIn({ line, searchPath })
    if (path !== undefined) shown.add(path)
  }

  return [...shown]
}

export function renderModelText(args: {
  window: readonly string[]
  total: number
  offset: number
  complaint: string
  partial?: string | undefined
}): string {
  const sections: string[] = []

  if (args.total === 0) sections.push('No matches found.')
  else if (args.window.length === 0) {
    sections.push(`No matches at offset ${args.offset}. There are ${args.total} matches in total.`)
  } else {
    sections.push(args.window.join('\n'))
    const next = args.offset + args.window.length
    if (args.partial !== undefined) {
      sections.push(
        `Showing matches ${args.offset + 1}-${next}. These results are incomplete because ${args.partial}. Narrow the pattern, glob or path to see the rest.`,
      )
    } else if (next < args.total) {
      sections.push(
        `Showing matches ${args.offset + 1}-${next} of ${args.total}. Call grep again with offset: ${next} for the next page. Or narrow the pattern.`,
      )
    }
  }

  if (args.complaint.length > 0) {
    sections.push(
      `Some paths could not be searched, so these results may be incomplete: ${args.complaint}`,
    )
  }

  return sections.join('\n\n')
}
