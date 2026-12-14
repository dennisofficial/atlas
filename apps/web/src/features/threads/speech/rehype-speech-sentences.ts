import { createSpeechKeyer, ESpeechSegment, splitSentences } from '@dltech/atlas-core'
import type { MessageRehypePlugin } from '@dltech/atlas-ui/ai/message-response'

type HastNode = {
  type: string
  tagName?: string
  value?: string
  properties?: Record<string, unknown>
  children?: HastNode[]
}

const PROSE_TAGS = new Set(['p', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'])
const SKIP_SUBTREES = new Set(['pre', 'table', 'ul', 'ol'])

const element = (args: {
  tagName: string
  properties: Record<string, unknown>
  children: HastNode[]
}): HastNode => ({
  type: 'element',
  tagName: args.tagName,
  properties: args.properties,
  children: args.children,
})

const text = (value: string): HastNode => ({ type: 'text', value })

const classNamesOf = (node: HastNode): string[] => {
  const value = node.properties?.className
  if (Array.isArray(value))
    return value.filter((entry): entry is string => typeof entry === 'string')
  return typeof value === 'string' ? value.split(/\s+/) : []
}

const kindOfFence = (node: HastNode): Exclude<ESpeechSegment, ESpeechSegment.Prose> => {
  const candidates = [node, ...(node.children ?? [])]
  const languages = candidates.flatMap((candidate) =>
    classNamesOf(candidate)
      .filter((name) => name.startsWith('language-'))
      .map((name) => name.slice('language-'.length)),
  )
  return languages.includes('mermaid') ? ESpeechSegment.Diagram : ESpeechSegment.Code
}

interface ITextNode {
  node: HastNode
  start: number
  end: number
}

const collectText = (node: HastNode, out: ITextNode[], cursor: { at: number }): void => {
  if (node.type === 'text') {
    const value = node.value ?? ''
    out.push({ node, start: cursor.at, end: cursor.at + value.length })
    cursor.at += value.length
    return
  }
  if (SKIP_SUBTREES.has(node.tagName ?? '')) return
  for (const child of node.children ?? []) collectText(child, out, cursor)
}

const normalizedOf = (textValue: string): { text: string; indexes: number[] } => {
  const chars: string[] = []
  const indexes: number[] = []
  let lastSpace = false
  for (let index = 0; index < textValue.length; index += 1) {
    const char = textValue[index] as string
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

const sentenceRangesOf = (
  textValue: string,
  keyer: ReturnType<typeof createSpeechKeyer>,
): { key: string; start: number; end: number }[] => {
  const normalized = normalizedOf(textValue)
  const ranges: { key: string; start: number; end: number }[] = []
  let cursor = 0
  for (const sentence of splitSentences(textValue)) {
    const at = normalized.text.indexOf(sentence, cursor)
    if (at < 0) continue
    const start = normalized.indexes[at]
    const last = normalized.indexes[at + sentence.length - 1]
    cursor = at + sentence.length
    if (start === undefined || last === undefined) continue
    ranges.push({ key: keyer.prose(sentence), start, end: last + 1 })
  }
  return ranges
}

const rewrite = (args: {
  node: HastNode
  nodes: readonly ITextNode[]
  ranges: readonly { key: string; start: number; end: number }[]
}): void => {
  const { node, nodes, ranges } = args
  const children = node.children
  if (children === undefined) return
  const next: HastNode[] = []
  for (const child of children) {
    if (child.type === 'text') {
      const span = nodes.find((entry) => entry.node === child)
      if (span === undefined) {
        next.push(child)
        continue
      }
      next.push(...splitText({ node: child, start: span.start, end: span.end, ranges }))
      continue
    }
    rewrite({ node: child, nodes, ranges })
    next.push(child)
  }
  node.children = next
}

const splitText = (args: {
  node: HastNode
  start: number
  end: number
  ranges: readonly { key: string; start: number; end: number }[]
}): HastNode[] => {
  const value = args.node.value ?? ''
  const boundaries = [args.start, args.end]
  for (const range of args.ranges) {
    if (range.end <= args.start || range.start >= args.end) continue
    boundaries.push(Math.max(args.start, range.start), Math.min(args.end, range.end))
  }
  const cuts = [...new Set(boundaries)].sort((left, right) => left - right)
  const out: HastNode[] = []
  for (let index = 0; index < cuts.length - 1; index += 1) {
    const from = cuts[index] as number
    const to = cuts[index + 1] as number
    if (to <= from) continue
    const piece = value.slice(from - args.start, to - args.start)
    const range = args.ranges.find((entry) => entry.start <= from && entry.end >= to)
    if (range === undefined) {
      out.push(text(piece))
      continue
    }
    out.push(
      element({
        tagName: 'span',
        properties: { 'data-speech-key': range.key, 'data-speech-kind': ESpeechSegment.Prose },
        children: [text(piece)],
      }),
    )
  }
  return out
}

const wrapProse = (args: { node: HastNode; keyer: ReturnType<typeof createSpeechKeyer> }): void => {
  const nodes: ITextNode[] = []
  collectText(args.node, nodes, { at: 0 })
  const value = nodes.map((entry) => entry.node.value ?? '').join('')
  if (value.trim() === '') return
  const ranges = sentenceRangesOf(value, args.keyer)
  if (ranges.length === 0) return
  rewrite({ node: args.node, nodes, ranges })
}

const visit = (args: { node: HastNode; keyer: ReturnType<typeof createSpeechKeyer> }): void => {
  const children = args.node.children
  if (children === undefined) return
  const next: HastNode[] = []
  for (const child of children) {
    const tagName = child.tagName ?? ''
    if (tagName === 'pre') {
      const kind = kindOfFence(child)
      next.push(
        element({
          tagName: 'div',
          properties: { 'data-speech-key': args.keyer.block(kind), 'data-speech-kind': kind },
          children: [child],
        }),
      )
      continue
    }
    if (tagName === 'table') {
      next.push(
        element({
          tagName: 'div',
          properties: {
            'data-speech-key': args.keyer.block(ESpeechSegment.Table),
            'data-speech-kind': ESpeechSegment.Table,
          },
          children: [child],
        }),
      )
      continue
    }
    if (PROSE_TAGS.has(tagName)) {
      wrapProse({ node: child, keyer: args.keyer })
      for (const nested of child.children ?? []) {
        if (nested.tagName === 'ul' || nested.tagName === 'ol')
          visit({ node: nested, keyer: args.keyer })
      }
      next.push(child)
      continue
    }
    visit({ node: child, keyer: args.keyer })
    next.push(child)
  }
  args.node.children = next
}

export function rehypeSpeechSentences(): MessageRehypePlugin {
  return () => (tree: unknown) => {
    visit({ node: tree as HastNode, keyer: createSpeechKeyer() })
  }
}
