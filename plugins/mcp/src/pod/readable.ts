const LONG_TEXT_CHARACTERS = 200

export const MAX_FILE_LINE_CHARACTERS = 1_000

const breakPointOf = (line: string): number => {
  const space = line.lastIndexOf(' ', MAX_FILE_LINE_CHARACTERS)
  return space > 0 ? space + 1 : MAX_FILE_LINE_CHARACTERS
}

const wrappedLineOf = (line: string): string[] => {
  const pieces: string[] = []
  let rest = line
  while (rest.length > MAX_FILE_LINE_CHARACTERS) {
    const at = breakPointOf(rest)
    pieces.push(rest.slice(0, at).trimEnd())
    rest = rest.slice(at)
  }
  pieces.push(rest)
  return pieces
}

export const wrappedLinesOf = (text: string): string =>
  text.split('\n').flatMap(wrappedLineOf).join('\n')

type Section = { path: string; text: string }

const isLongText = (text: string): boolean =>
  text.includes('\n') || text.length > LONG_TEXT_CHARACTERS

const childPathOf = (args: { parent: string; key: string | number }): string => {
  if (typeof args.key === 'number') return `${args.parent}[${args.key}]`
  return args.parent === '' ? args.key : `${args.parent}.${args.key}`
}

const skeletonOf = (args: { value: unknown; path: string; sections: Section[] }): unknown => {
  const { value, path, sections } = args
  if (typeof value === 'string') {
    if (!isLongText(value)) return value
    const at = path === '' ? 'text' : path
    sections.push({ path: at, text: value })
    return `[written out below under ${at}]`
  }
  if (Array.isArray(value)) {
    return value.map((item, index) =>
      skeletonOf({ value: item, path: childPathOf({ parent: path, key: index }), sections }),
    )
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        skeletonOf({ value: item, path: childPathOf({ parent: path, key }), sections }),
      ]),
    )
  }
  return value
}

const parsedJsonOf = (text: string): unknown => {
  const trimmed = text.trimStart()
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return undefined
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

const readableValueOf = (value: unknown): string => {
  const sections: Section[] = []
  const skeleton = JSON.stringify(skeletonOf({ value, path: '', sections }), null, 2) ?? ''
  if (sections.length === 0) return skeleton
  const written = sections.map((section) => `=== ${section.path} ===\n${section.text}`)
  return [skeleton, ...written].join('\n\n')
}

export const readableTextOf = (value: unknown): string => {
  if (typeof value !== 'string') return readableValueOf(value)
  const parsed = parsedJsonOf(value)
  return parsed === undefined ? value : readableValueOf(parsed)
}
