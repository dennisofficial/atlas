export const SKILL_TEXT_LINE_LIMIT = 2_000

export const SKILL_TEXT_LINE_CHARS = 2_000

export const SKILL_TEXT_BYTE_LIMIT = 262_144

export type SkillTextWindow = {
  text: string
  totalLines: number
  linesShown: number
  nextLine: number
  truncated: boolean
  clippedLines: number
  pastEnd: boolean
}

const encoder = new TextEncoder()

const withoutCarriageReturn = (line: string): string =>
  line.endsWith('\r') ? line.slice(0, -1) : line

const linesOf = (text: string): readonly string[] => {
  if (text === '') return []
  const lines = text.split('\n')
  if (lines[lines.length - 1] === '') lines.pop()
  return lines.map(withoutCarriageReturn)
}

export const skillTextWindowOf = (args: {
  text: string
  offset?: number | undefined
  limit?: number | undefined
}): SkillTextWindow => {
  const firstLine = Math.max(args.offset ?? 1, 1)
  const limit = Math.min(Math.max(args.limit ?? SKILL_TEXT_LINE_LIMIT, 1), SKILL_TEXT_LINE_LIMIT)
  const lines = linesOf(args.text)
  const totalLines = lines.length
  const kept: string[] = []
  let bytes = 0
  let clippedLines = 0
  let truncated = false

  for (let index = firstLine - 1; index < lines.length; index += 1) {
    if (kept.length >= limit) {
      truncated = true
      break
    }
    const line = lines[index] ?? ''
    const clipped =
      line.length > SKILL_TEXT_LINE_CHARS ? line.slice(0, SKILL_TEXT_LINE_CHARS) : line
    if (clipped.length < line.length) clippedLines += 1
    const lineBytes = encoder.encode(clipped).byteLength + 1
    if (kept.length > 0 && bytes + lineBytes > SKILL_TEXT_BYTE_LIMIT) {
      truncated = true
      break
    }
    bytes += lineBytes
    kept.push(clipped)
  }

  return {
    text: kept.join('\n'),
    totalLines,
    linesShown: kept.length,
    nextLine: firstLine + kept.length,
    truncated,
    clippedLines,
    pastEnd: kept.length === 0 && totalLines > 0,
  }
}
