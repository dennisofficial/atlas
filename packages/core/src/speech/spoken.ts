const URL = /https?:\/\/[^\s]*/g
const ARROW = /\s*(?:\u2192|\u27f6)\s*/g
const ASCII_ARROW = /\s*->\s*/g
const APPROX = /\s*\u2248\s*/g
const TIMES = /(\d)\s*\u00d7\s*/g
const EMOJI = /\p{Extended_Pictographic}/gu
const EMOJI_JOINERS = /[\uFE0F\u200D]/g
const WORD_CHAR = /[\p{L}\p{N}]/u

const keepInnerUnderscore = (
  run: string,
  before: string | undefined,
  after: string | undefined,
): string => {
  const left = before !== undefined && WORD_CHAR.test(before)
  const right = after !== undefined && WORD_CHAR.test(after)
  return left && right ? run : ''
}

const stripEmphasis = (text: string): string =>
  text.replace(/_+/g, (run, offset: number, full: string) =>
    keepInnerUnderscore(run, full[offset - 1], full[offset + run.length]),
  )

export function spokenFormOf(display: string): string {
  const spoken = display
    .replace(URL, 'link')
    .replace(ARROW, ' to ')
    .replace(ASCII_ARROW, ' to ')
    .replace(APPROX, ' about ')
    .replace(TIMES, '$1x')
    .replace(EMOJI, '')
    .replace(EMOJI_JOINERS, '')
    .replace(/`/g, '')
    .replace(/[*#|]/g, '')
  return stripEmphasis(spoken).replace(/\s+/g, ' ').trim()
}
