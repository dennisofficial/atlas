import type { ImagePart, ModelPart, TextPart } from '@dltech/atlas-core'

import { MAX_FILE_LINE_CHARACTERS, readableTextOf, wrappedLinesOf } from './readable'
import { asRecord, type McpCallResult } from './types'

export const MAX_MODEL_TEXT_CHARACTERS = 30_000

export type RenderedResult = {
  text: string
  parts: readonly ModelPart[]
  hasImages: boolean
}

export type SavedResult = { ok: true; path: string } | { ok: false; reason: string }

const textBlockOf = (block: unknown): string | undefined => {
  const record = asRecord(block)
  if (record === undefined || record['type'] !== 'text') return undefined
  return typeof record['text'] === 'string' ? record['text'] : undefined
}

const imageBlockOf = (block: unknown): ImagePart | undefined => {
  const record = asRecord(block)
  if (record === undefined || record['type'] !== 'image') return undefined
  const data = record['data']
  const mediaType = record['mimeType']
  if (typeof data !== 'string' || typeof mediaType !== 'string') return undefined
  return { type: 'image', bytes: { kind: 'inline', data }, mediaType }
}

const blockNameOf = (block: unknown): string => {
  const record = asRecord(block)
  const type = record?.['type']
  return typeof type === 'string' ? type : 'unknown'
}

const stringifyRaw = (raw: unknown): string =>
  typeof raw === 'string' ? raw : (JSON.stringify(raw) ?? '')

export const renderContent = (raw: unknown): RenderedResult => {
  if (raw === undefined) return { text: '', parts: [], hasImages: false }

  if (!Array.isArray(raw)) {
    const text = stringifyRaw(raw)
    return { text, parts: [{ type: 'text', text }], hasImages: false }
  }

  const texts: TextPart[] = []
  const images: ImagePart[] = []
  const dropped: string[] = []
  for (const block of raw) {
    const image = imageBlockOf(block)
    const text = textBlockOf(block)
    if (image !== undefined) images.push(image)
    else if (text !== undefined) texts.push({ type: 'text', text })
    else dropped.push(blockNameOf(block))
  }

  const notes = dropped.map(
    (name) => `[one ${name} block was dropped because Atlas renders text and images only]`,
  )
  const text = [...texts.map((part) => part.text), ...notes].join('\n')
  return { text, parts: [{ type: 'text', text }, ...images], hasImages: images.length > 0 }
}

export const renderCall = (result: McpCallResult): RenderedResult =>
  renderContent(result.structuredContent ?? result.content)

export const isOverLimit = (text: string): boolean => text.length > MAX_MODEL_TEXT_CHARACTERS

const unwrappedFileTextOf = (result: McpCallResult): string => {
  if (result.structuredContent !== undefined) return readableTextOf(result.structuredContent)
  if (!Array.isArray(result.content)) return readableTextOf(result.content)
  return result.content
    .map(textBlockOf)
    .filter((text): text is string => text !== undefined)
    .map(readableTextOf)
    .join('\n\n')
}

export const fileTextOf = (result: McpCallResult): string =>
  wrappedLinesOf(unwrappedFileTextOf(result))

const noteOf = (args: { total: number; saved: SavedResult }): string => {
  const head = `[Only the first ${MAX_MODEL_TEXT_CHARACTERS} of ${args.total} characters are shown.`
  if (!args.saved.ok) return `${head} The full result could not be saved: ${args.saved.reason}]`
  return `${head} The full result is saved at ${args.saved.path}, with long text fields written out line by line and lines over ${MAX_FILE_LINE_CHARACTERS} characters wrapped at a space. Use read or grep on that path for anything you do not see here.]`
}

export const previewOf = (args: { text: string; saved: SavedResult }): string =>
  `${args.text.slice(0, MAX_MODEL_TEXT_CHARACTERS)}\n${noteOf({ total: args.text.length, saved: args.saved })}`

export const cappedOf = (text: string): string =>
  isOverLimit(text)
    ? `${text.slice(0, MAX_MODEL_TEXT_CHARACTERS)}\n[Only the first ${MAX_MODEL_TEXT_CHARACTERS} of ${text.length} characters are shown.]`
    : text

const withoutInlineData = (block: unknown): unknown => {
  const record = asRecord(block)
  if (record === undefined || imageBlockOf(block) === undefined) return block
  const { data: _data, ...rest } = record
  return { ...rest, withheld: true }
}

export const contentWithoutPictureData = (raw: unknown): unknown =>
  Array.isArray(raw) ? raw.map(withoutInlineData) : raw

const pictureNote = (count: number): string =>
  `[${count} picture${count === 1 ? '' : 's'} came back with this MCP task result. Atlas delivers pictures only inside a live call, so ${count === 1 ? 'it is' : 'they are'} not here.]`

export const taskResultTextOf = (result: McpCallResult): string => {
  const rendered = renderContent(result.structuredContent ?? result.content)
  const pictures = rendered.parts.filter((part) => part.type === 'image').length
  const sections = [rendered.text.trimEnd()]
  if (pictures > 0) sections.push(pictureNote(pictures))
  const text = sections.filter((section) => section !== '').join('\n\n')
  return cappedOf(text === '' ? '[The task ended without a result.]' : text)
}
