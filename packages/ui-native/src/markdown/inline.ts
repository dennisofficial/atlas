import { readAutolink } from './autolink'
import { type DefinitionMap, destinationAt } from './destination'
import { isMdLinkHref } from './link-press'

export enum EMdSpan {
  Text = 'text',
  Code = 'code',
  Strong = 'strong',
  Em = 'em',
  Strike = 'strike',
  Link = 'link',
  Image = 'image',
  Math = 'math',
}

export type MdSpan =
  | { type: EMdSpan.Text; value: string }
  | { type: EMdSpan.Code; value: string }
  | { type: EMdSpan.Strong; children: MdSpan[] }
  | { type: EMdSpan.Em; children: MdSpan[] }
  | { type: EMdSpan.Strike; children: MdSpan[] }
  | { type: EMdSpan.Link; href: string; captured?: true; children: MdSpan[] }
  | { type: EMdSpan.Image; source: string; alt: string }
  | { type: EMdSpan.Math; value: string }

export type { DefinitionMap } from './destination'

export type SourcePredicate = (source: string) => boolean

interface IInline {
  spans: MdSpan[]
  next: number
}

interface IInlineArgs {
  text: string
  index: number
  depth: number
  inLink: boolean
  definitions: DefinitionMap
  isCaptured: SourcePredicate | undefined
}

const ESCAPABLE = '\\`*_{}[]()#+-.!|~>$'
const DELIMITERS = '`*_~'
const MAX_EMPHASIS_DEPTH = 2
const EMPTY_DEFINITIONS: DefinitionMap = new Map()

const isSpace = (char: string | undefined) => char === undefined || /\s/.test(char)
const isWord = (char: string | undefined) => char !== undefined && /[\p{L}\p{N}]/u.test(char)

const runLength = ({ text, index }: { text: string; index: number }) => {
  const char = text.charAt(index)
  let end = index
  while (text.charAt(end) === char && end < text.length) end++
  return end - index
}

const tryCode = ({ text, index }: IInlineArgs): IInline | null => {
  if (text.charAt(index) !== '`') return null
  const size = runLength({ text, index })
  let cursor = index + size
  while (cursor < text.length) {
    if (text.charAt(cursor) !== '`') {
      cursor++
      continue
    }
    const run = runLength({ text, index: cursor })
    if (run === size) {
      const value = text.slice(index + size, cursor).trim()
      return value === '' ? null : { spans: [{ type: EMdSpan.Code, value }], next: cursor + run }
    }
    cursor += run
  }
  return null
}

const tryMath = ({ text, index }: IInlineArgs): IInline | null => {
  if (text.charAt(index) !== '$' || text.charAt(index + 1) !== '$') return null
  let cursor = index + 2
  while (cursor < text.length) {
    if (text.charAt(cursor) === '\\') {
      cursor += 2
      continue
    }
    if (text.charAt(cursor) === '$' && text.charAt(cursor + 1) === '$') {
      const value = text.slice(index + 2, cursor).trim()
      return value === '' ? null : { spans: [{ type: EMdSpan.Math, value }], next: cursor + 2 }
    }
    cursor++
  }
  return null
}

const findClose = ({
  text,
  from,
  marker,
  definitions,
  isCaptured,
}: {
  text: string
  from: number
  marker: string
  definitions: DefinitionMap
  isCaptured: SourcePredicate | undefined
}) => {
  const char = marker.charAt(0)
  let cursor = from
  while (cursor < text.length) {
    const current = text.charAt(cursor)
    if (current === '\\') {
      cursor += 2
      continue
    }
    if (current === '`') {
      const code = tryCode({
        text,
        index: cursor,
        depth: 0,
        inLink: false,
        definitions,
        isCaptured,
      })
      cursor = code ? code.next : cursor + runLength({ text, index: cursor })
      continue
    }
    if (current === '$' && text.charAt(cursor + 1) === '$') {
      const math = tryMath({
        text,
        index: cursor,
        depth: 0,
        inLink: false,
        definitions,
        isCaptured,
      })
      cursor = math ? math.next : cursor + 2
      continue
    }
    if (current !== char) {
      cursor++
      continue
    }
    const run = runLength({ text, index: cursor })
    const closes =
      run >= marker.length &&
      cursor > from &&
      !isSpace(text[cursor - 1]) &&
      (char !== '_' || !isWord(text[cursor + run]))
    if (closes) return cursor + run - marker.length
    cursor += run
  }
  return -1
}

const wrapPaired = ({
  char,
  run,
  children,
}: {
  char: string
  run: number
  children: MdSpan[]
}): MdSpan => {
  if (char === '~') return { type: EMdSpan.Strike, children }
  if (run === 1) return { type: EMdSpan.Em, children }
  if (run === 2) return { type: EMdSpan.Strong, children }
  return { type: EMdSpan.Em, children: [{ type: EMdSpan.Strong, children }] }
}

const tryPaired = (args: IInlineArgs): IInline | null => {
  const { text, index, depth, inLink, definitions, isCaptured } = args
  const char = text.charAt(index)
  if (depth >= MAX_EMPHASIS_DEPTH || (char !== '*' && char !== '_' && char !== '~')) return null
  const run = runLength({ text, index })
  if (run > 3 || (char === '~' && run !== 2)) return null
  const start = index + run
  if (isSpace(text[start])) return null
  if (char === '_' && isWord(text[index - 1])) return null
  const close = findClose({ text, from: start, marker: char.repeat(run), definitions, isCaptured })
  if (close < 0) return null
  const children = parseInline({
    text: text.slice(start, close),
    depth: depth + 1,
    inLink,
    definitions,
    isCaptured,
  })
  return { spans: [wrapPaired({ char, run, children })], next: close + run }
}

const linkSpan = ({
  target,
  children,
  isCaptured,
}: {
  target: string
  children: MdSpan[]
  isCaptured: SourcePredicate | undefined
}): MdSpan | null => {
  if (isCaptured?.(target) === true) {
    return { type: EMdSpan.Link, href: target, captured: true, children }
  }
  if (isMdLinkHref(target)) return { type: EMdSpan.Link, href: target, children }
  return null
}

const tryLink = ({ text, index, depth, definitions, isCaptured }: IInlineArgs): IInline | null => {
  if (text.charAt(index) !== '[') return null
  const labelEnd = text.indexOf(']', index + 1)
  if (labelEnd < 0) return null
  const label = text.slice(index + 1, labelEnd)
  const found = destinationAt({ text, labelEnd, label, definitions })
  if (found === null) return null
  const parsed = parseInline({
    text: label,
    depth: depth + 1,
    inLink: true,
    definitions,
    isCaptured,
  })
  const children =
    parsed.length > 0 ? parsed : [{ type: EMdSpan.Text as const, value: found.target }]
  const span = linkSpan({ target: found.target, children, isCaptured })
  return { spans: span === null ? children : [span], next: found.next }
}

const tryImage = ({ text, index, inLink, definitions }: IInlineArgs): IInline | null => {
  if (inLink || text.charAt(index) !== '!' || text.charAt(index + 1) !== '[') return null
  const labelEnd = text.indexOf(']', index + 2)
  if (labelEnd < 0) return null
  const alt = text.slice(index + 2, labelEnd)
  const found = destinationAt({ text, labelEnd, label: alt, definitions })
  if (found === null) return null
  return { spans: [{ type: EMdSpan.Image, source: found.target, alt }], next: found.next }
}

const tryAutolink = ({ text, index, inLink }: IInlineArgs): IInline | null => {
  if (inLink) return null
  const autolink = readAutolink({ text, index })
  if (!autolink) return null
  const label: MdSpan = { type: EMdSpan.Text, value: autolink.label }
  const spans: MdSpan[] = isMdLinkHref(autolink.href)
    ? [{ type: EMdSpan.Link, href: autolink.href, children: [label] }]
    : [label]
  return { spans, next: autolink.next }
}

export const parseInline = ({
  text,
  depth,
  inLink = false,
  definitions = EMPTY_DEFINITIONS,
  isCaptured,
}: {
  text: string
  depth: number
  inLink?: boolean
  definitions?: DefinitionMap
  isCaptured?: SourcePredicate | undefined
}): MdSpan[] => {
  const spans: MdSpan[] = []
  const push = (span: MdSpan) => {
    const last = spans[spans.length - 1]
    if (span.type === EMdSpan.Text && last?.type === EMdSpan.Text) last.value += span.value
    else spans.push(span)
  }
  let index = 0
  while (index < text.length) {
    const char = text.charAt(index)
    const following = text[index + 1]
    if (char === '\\' && following !== undefined && ESCAPABLE.includes(following)) {
      push({ type: EMdSpan.Text, value: following })
      index += 2
      continue
    }
    const args = { text, index, depth, inLink, definitions, isCaptured }
    const found =
      tryImage(args) ??
      tryMath(args) ??
      tryCode(args) ??
      tryLink(args) ??
      tryAutolink(args) ??
      tryPaired(args)
    if (found) {
      found.spans.forEach(push)
      index = found.next
      continue
    }
    const width = DELIMITERS.includes(char) ? runLength({ text, index }) : 1
    push({ type: EMdSpan.Text, value: text.slice(index, index + width) })
    index += width
  }
  return spans
}
