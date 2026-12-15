import { EMdSpan, type MdSpan } from './inline'
import { EMdBlock, type MdBlock, parseMarkdown } from './parse'

export type TSpeechBlockKind = 'code' | 'table' | 'diagram'

export interface ISpeechKeyerLike {
  prose(display: string): string
  block(kind: TSpeechBlockKind): string
}

export interface IMarkdownSpeech {
  activeKey: string | null
  isDone: (key: string) => boolean
  onPressKey: (key: string) => void
  split: (text: string) => string[]
  createKeyer: () => ISpeechKeyerLike
}

export interface ISpeechSentence {
  key: string
  spans: MdSpan[]
}

export interface ISpeechIndex {
  sentences: Map<object, ISpeechSentence[]>
  blocks: Map<object, string>
  keys: string[]
}

const spanPlain = (span: MdSpan): string => {
  if (span.type === EMdSpan.Text || span.type === EMdSpan.Code) return span.value
  if (span.type === EMdSpan.Image) return span.alt
  if (span.type === EMdSpan.Math) return `$$${span.value}$$`
  return span.children.map(spanPlain).join('')
}

const spansPlain = (spans: readonly MdSpan[]): string => spans.map(spanPlain).join('')

const slicePlainSpan = ({ span, from, to }: { span: MdSpan; from: number; to: number }): MdSpan => {
  if (span.type === EMdSpan.Text || span.type === EMdSpan.Code) {
    return { type: span.type, value: span.value.slice(from, to) }
  }
  if (span.type === EMdSpan.Strong || span.type === EMdSpan.Em) {
    return { type: span.type, children: sliceSpans({ spans: span.children, from, to }) }
  }
  if (span.type === EMdSpan.Strike) {
    return { type: span.type, children: sliceSpans({ spans: span.children, from, to }) }
  }
  if (span.type === EMdSpan.Link) {
    return {
      ...span,
      children: sliceSpans({ spans: span.children, from, to }),
    }
  }
  return span
}

const sliceSpans = ({
  spans,
  from,
  to,
}: {
  spans: readonly MdSpan[]
  from: number
  to: number
}): MdSpan[] => {
  const out: MdSpan[] = []
  let offset = 0
  for (const span of spans) {
    const length = spanPlain(span).length
    const start = Math.max(from - offset, 0)
    const end = Math.min(to - offset, length)
    if (end > start) out.push(slicePlainSpan({ span, from: start, to: end }))
    offset += length
  }
  return out
}

const normalizedMap = (text: string): { text: string; indexes: number[] } => {
  const chars: string[] = []
  const indexes: number[] = []
  let lastSpace = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index] as string
    if (/\s/.test(char)) {
      if (lastSpace) continue
      chars.push(' ')
      indexes.push(index)
      lastSpace = true
      continue
    }
    lastSpace = false
    chars.push(char)
    indexes.push(index)
  }
  while (chars[0] === ' ') {
    chars.shift()
    indexes.shift()
  }
  while (chars[chars.length - 1] === ' ') {
    chars.pop()
    indexes.pop()
  }
  return { text: chars.join(''), indexes }
}

const sentenceRanges = ({
  plain,
  sentences,
}: {
  plain: string
  sentences: readonly string[]
}): [number, number][] => {
  const normalized = normalizedMap(plain)
  const ranges: [number, number][] = []
  let cursor = 0
  for (const sentence of sentences) {
    const at = normalized.text.indexOf(sentence, cursor)
    if (at === -1) continue
    const start = normalized.indexes[at]
    const last = normalized.indexes[at + sentence.length - 1]
    cursor = at + sentence.length
    if (start === undefined || last === undefined) continue
    ranges.push([start, last + 1])
  }
  return ranges
}

const sentencesOf = ({
  spans,
  keyer,
  split,
}: {
  spans: readonly MdSpan[]
  keyer: ISpeechKeyerLike
  split: (text: string) => string[]
}): ISpeechSentence[] => {
  const plain = spansPlain(spans)
  const sentences = split(plain)
  const ranges = sentenceRanges({ plain, sentences })
  return sentences.map((sentence, index) => {
    const range = ranges[index]
    return {
      key: keyer.prose(sentence),
      spans:
        range === undefined ? spans.slice() : sliceSpans({ spans, from: range[0], to: range[1] }),
    }
  })
}

const walk = ({
  blocks,
  keyer,
  split,
  index,
}: {
  blocks: readonly MdBlock[]
  keyer: ISpeechKeyerLike
  split: (text: string) => string[]
  index: ISpeechIndex
}): void => {
  for (const block of blocks) {
    if (block.type === EMdBlock.Paragraph || block.type === EMdBlock.Heading) {
      const sentences = sentencesOf({ spans: block.spans, keyer, split })
      index.sentences.set(block, sentences)
      index.keys.push(...sentences.map((sentence) => sentence.key))
      continue
    }
    if (block.type === EMdBlock.Quote) {
      walk({ blocks: block.blocks, keyer, split, index })
      continue
    }
    if (block.type === EMdBlock.List) {
      for (const item of block.items) {
        const sentences = sentencesOf({ spans: item.spans, keyer, split })
        index.sentences.set(item, sentences)
        index.keys.push(...sentences.map((sentence) => sentence.key))
      }
      continue
    }
    if (block.type === EMdBlock.Code) {
      const kind: TSpeechBlockKind =
        block.language?.toLowerCase() === 'mermaid' ? 'diagram' : 'code'
      const key = keyer.block(kind)
      index.blocks.set(block, key)
      index.keys.push(key)
      continue
    }
    if (block.type === EMdBlock.Table) {
      const key = keyer.block('table')
      index.blocks.set(block, key)
      index.keys.push(key)
    }
  }
}

export const speechIndexOf = (
  blocks: readonly MdBlock[],
  speech: IMarkdownSpeech,
): ISpeechIndex => {
  const index: ISpeechIndex = { sentences: new Map(), blocks: new Map(), keys: [] }
  walk({ blocks, keyer: speech.createKeyer(), split: speech.split, index })
  return index
}

export const speechKeysOf = ({
  markdown,
  split,
  createKeyer,
}: {
  markdown: string
  split: (text: string) => string[]
  createKeyer: () => ISpeechKeyerLike
}): string[] => {
  const blocks = parseMarkdown(markdown)
  return speechIndexOf(blocks, {
    activeKey: null,
    isDone: () => false,
    onPressKey: () => undefined,
    split,
    createKeyer,
  }).keys
}
