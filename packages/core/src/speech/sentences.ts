import { oneLine } from '../text/one-line'

const MAX_SENTENCE_LENGTH = 280
const CLOSING = ')"\'\u201d\u2019]'
const OPENING = '"\'`\u201c\u2018('
const ABBREVIATIONS = new Set([
  'e.g',
  'i.e',
  'etc',
  'vs',
  'mr',
  'mrs',
  'dr',
  'approx',
  'cf',
  'fig',
  'no',
])

const startsSentence = (char: string): boolean => /[A-Z0-9]/.test(char) || OPENING.includes(char)

const precedingToken = (text: string, dot: number): string => {
  let start = dot
  while (start > 0 && /[A-Za-z0-9.]/.test(text[start - 1] as string)) start -= 1
  return text.slice(start, dot)
}

const isAbbreviation = (text: string, dot: number): boolean => {
  const token = precedingToken(text, dot)
  return ABBREVIATIONS.has(token.toLowerCase()) || /^[A-Z]$/.test(token)
}

const closeRun = (text: string, from: number): number => {
  let cursor = from
  while (cursor < text.length && CLOSING.includes(text[cursor] as string)) cursor += 1
  return cursor
}

const skipSpaces = (text: string, from: number): number => {
  let cursor = from
  while (cursor < text.length && text[cursor] === ' ') cursor += 1
  return cursor
}

const isBoundary = (text: string, at: number): number | undefined => {
  const mark = text[at]
  if (mark !== '.' && mark !== '!' && mark !== '?') return undefined
  if (text[closeRun(text, at + 1)] !== ' ') return undefined
  const next = skipSpaces(text, closeRun(text, at + 1))
  if (next >= text.length) return undefined
  if (!startsSentence(text[next] as string)) return undefined
  if (mark === '.' && isAbbreviation(text, at)) return undefined
  return next
}

const spaceIndices = (text: string): number[] => {
  const indices: number[] = []
  for (let i = 0; i < text.length; i += 1) if (text[i] === ' ') indices.push(i)
  return indices
}

const nearestMiddle = (text: string, candidates: readonly number[]): number | undefined => {
  const middle = text.length / 2
  let best: number | undefined
  for (const index of candidates) {
    if (best === undefined || Math.abs(index - middle) < Math.abs(best - middle)) best = index
  }
  return best
}

const splitAt = (text: string, separator: string): [string, string] | undefined => {
  const candidates = spaceIndices(text).filter((index) => text[index - 1] === separator)
  const at = nearestMiddle(text, candidates)
  if (at === undefined) return undefined
  return [text.slice(0, at), text.slice(at + 1)]
}

const splitAtWord = (text: string): [string, string] | undefined => {
  const at = nearestMiddle(text, spaceIndices(text))
  if (at === undefined || at === 0 || at === text.length - 1) return undefined
  return [text.slice(0, at), text.slice(at + 1)]
}

const splitLong = (text: string): string[] => {
  if (text.length <= MAX_SENTENCE_LENGTH) return [text]
  const split = splitAt(text, ';') ?? splitAt(text, ',') ?? splitAtWord(text)
  if (!split) return [text]
  return [...splitLong(split[0]), ...splitLong(split[1])]
}

export function splitSentences(text: string): string[] {
  const normalized = oneLine(text)
  if (normalized === '') return []
  const pieces: string[] = []
  let start = 0
  let at = 0
  while (at < normalized.length) {
    const next = isBoundary(normalized, at)
    if (next === undefined) {
      at += 1
      continue
    }
    const piece = normalized.slice(start, next).trim()
    if (piece !== '') pieces.push(piece)
    start = next
    at = next
  }
  const tail = normalized.slice(start).trim()
  if (tail !== '') pieces.push(tail)
  return pieces.flatMap(splitLong)
}
