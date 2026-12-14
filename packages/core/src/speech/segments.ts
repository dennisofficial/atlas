import { createSpeechKeyer, ESpeechSegment } from './keyer'
import { splitSentences } from './sentences'
import { spokenFormOf } from './spoken'

export interface ISpeechSegment {
  key: string
  kind: ESpeechSegment
  display: string
  spoken: string
}

const NUMBER_WORDS = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
]

const numberWord = (count: number): string =>
  count >= 0 && count <= 10 ? (NUMBER_WORDS[count] as string) : String(count)

const plural = (count: number, one: string, many: string): string => (count === 1 ? one : many)

const CODE_LINE = /^(\s*)(`{3,}|~{3,})(.*)$/
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/
const HORIZONTAL = /^\s*(?:(?:\*\s*){3,}|(?:-\s*){3,}|(?:_\s*){3,})$/
const BLOCKQUOTE = /^\s*>/
const LIST_ITEM = /^\s*(?:[-*+]|\d+[.)])\s+(.*)$/
const TASK_BOX = /^\s*\[[ xX]\]\s*/

const isTableSeparator = (line: string): boolean =>
  line.includes('-') && line.includes('|') && /^\s*\|?[\s:|-]+\|?\s*$/.test(line)

const isTableStart = (lines: readonly string[], at: number): boolean =>
  (lines[at] ?? '').includes('|') &&
  at + 1 < lines.length &&
  isTableSeparator(lines[at + 1] as string)

const isPlainStart = (lines: readonly string[], at: number): boolean => {
  const line = lines[at] as string
  return (
    CODE_LINE.test(line) ||
    HEADING.test(line) ||
    HORIZONTAL.test(line) ||
    BLOCKQUOTE.test(line) ||
    LIST_ITEM.test(line) ||
    isTableStart(lines, at)
  )
}

const restoreCode = (text: string, spans: readonly string[]): string =>
  text.replace(/\u0000(\d+)\u0000/g, (_, index: string) => spans[Number(index)] as string)

export function plainInlineOf(markdownInline: string): string {
  const spans: string[] = []
  const protectedText = markdownInline.replace(/`+([^`]*)`+/g, (_, inner: string) => {
    spans.push(inner.trim())
    return `\u0000${spans.length - 1}\u0000`
  })
  const plain = protectedText
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<(https?:\/\/[^>]+)>/g, '$1')
    .replace(/(?<![\w*])\*\*(.+?)\*\*(?![\w*])/g, '$1')
    .replace(/(?<![\w_])__(.+?)__(?![\w_])/g, '$1')
    .replace(/(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])/g, '$1')
    .replace(/(?<![\w_])_(?!\s)(.+?)(?<!\s)_(?![\w_])/g, '$1')
    .replace(/~~(.+?)~~/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/\\(.)/g, '$1')
  return restoreCode(plain, spans)
}

const pushBlockSegments = (
  target: ISpeechSegment[],
  keyer: ReturnType<typeof createSpeechKeyer>,
  text: string,
): void => {
  for (const sentence of splitSentences(plainInlineOf(text))) {
    const spoken = spokenFormOf(sentence)
    if (spoken === '') continue
    target.push({
      key: keyer.prose(sentence),
      kind: ESpeechSegment.Prose,
      display: sentence,
      spoken,
    })
  }
}

const pushFence = (
  target: ISpeechSegment[],
  keyer: ReturnType<typeof createSpeechKeyer>,
  info: string,
  lineCount: number,
): void => {
  const kind = info.split(/\s+/)[0] === 'mermaid' ? ESpeechSegment.Diagram : ESpeechSegment.Code
  const spoken =
    kind === ESpeechSegment.Diagram
      ? 'Diagram, skipped.'
      : `Code block, ${numberWord(lineCount)} ${plural(lineCount, 'line', 'lines')}, skipped.`
  target.push({
    key: keyer.block(kind as Exclude<ESpeechSegment, ESpeechSegment.Prose>),
    kind,
    display: spoken,
    spoken,
  })
}

export function speechSegmentsOf(markdown: string): ISpeechSegment[] {
  const lines = markdown.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/)
  const segments: ISpeechSegment[] = []
  const keyer = createSpeechKeyer()
  let i = 0
  while (i < lines.length) {
    const line = lines[i] as string
    if (line.trim() === '') {
      i += 1
      continue
    }
    const fence = line.match(CODE_LINE)
    if (fence) {
      const marker = fence[2] as string
      const body: string[] = []
      let end = i + 1
      while (end < lines.length) {
        const close = (lines[end] as string).match(/^(\s*)(`{3,}|~{3,})\s*$/)
        if (
          close &&
          (close[2] as string)[0] === marker[0] &&
          (close[2] as string).length >= marker.length
        ) {
          end += 1
          break
        }
        body.push(lines[end] as string)
        end += 1
      }
      pushFence(segments, keyer, fence[3] ?? '', body.length)
      i = end
      continue
    }
    if (isTableStart(lines, i)) {
      let end = i + 2
      let rows = 0
      while (
        end < lines.length &&
        (lines[end] as string).trim() !== '' &&
        (lines[end] as string).includes('|')
      ) {
        rows += 1
        end += 1
      }
      const spoken = `Table, ${numberWord(rows)} ${plural(rows, 'row', 'rows')}, skipped.`
      segments.push({
        key: keyer.block(ESpeechSegment.Table),
        kind: ESpeechSegment.Table,
        display: spoken,
        spoken,
      })
      i = end
      continue
    }
    const heading = line.match(HEADING)
    if (heading) {
      pushBlockSegments(segments, keyer, heading[2] as string)
      i += 1
      continue
    }
    if (HORIZONTAL.test(line)) {
      i += 1
      continue
    }
    if (BLOCKQUOTE.test(line)) {
      const parts: string[] = []
      while (i < lines.length && BLOCKQUOTE.test(lines[i] as string)) {
        parts.push((lines[i] as string).replace(/^\s*>\s?/, ''))
        i += 1
      }
      pushBlockSegments(segments, keyer, parts.join(' '))
      continue
    }
    const item = line.match(LIST_ITEM)
    if (item) {
      const parts: string[] = [(item[1] as string).replace(TASK_BOX, '')]
      let end = i + 1
      while (end < lines.length) {
        const next = lines[end] as string
        if (next.trim() === '' || LIST_ITEM.test(next) || !/^\s+\S/.test(next)) break
        parts.push(next.trim())
        end += 1
      }
      pushBlockSegments(segments, keyer, parts.join(' '))
      i = end
      continue
    }
    const parts: string[] = [line]
    let end = i + 1
    while (
      end < lines.length &&
      (lines[end] as string).trim() !== '' &&
      !isPlainStart(lines, end)
    ) {
      parts.push(lines[end] as string)
      end += 1
    }
    pushBlockSegments(segments, keyer, parts.join(' '))
    i = end
  }
  return segments
}
