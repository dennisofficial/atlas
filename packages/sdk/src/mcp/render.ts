import { isRecord, type ImagePart, type ModelPart, type TextPart } from '@dltech/atlas-core'

export const MAX_MODEL_TEXT_CHARACTERS = 30_000

export type McpCallResult = {
  content?: unknown
  structuredContent?: unknown
  isError?: boolean
}

export type RenderedResult = {
  text: string
  parts: readonly ModelPart[]
}

const textBlockOf = (block: unknown): string | undefined => {
  if (!isRecord(block) || block['type'] !== 'text') return undefined
  return typeof block['text'] === 'string' ? block['text'] : undefined
}

const imageBlockOf = (block: unknown): ImagePart | undefined => {
  if (!isRecord(block) || block['type'] !== 'image') return undefined
  const data = block['data']
  const mediaType = block['mimeType']
  if (typeof data !== 'string' || typeof mediaType !== 'string') return undefined
  return { type: 'image', bytes: { kind: 'inline', data }, mediaType }
}

const blockNameOf = (block: unknown): string => {
  const type = isRecord(block) ? block['type'] : undefined
  return typeof type === 'string' ? type : 'unknown'
}

const stringifyRaw = (raw: unknown): string =>
  typeof raw === 'string' ? raw : (JSON.stringify(raw) ?? '')

const renderContent = (raw: unknown): RenderedResult => {
  if (raw === undefined) return { text: '', parts: [] }
  if (!Array.isArray(raw)) {
    const text = stringifyRaw(raw)
    return { text, parts: [{ type: 'text', text }] }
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
  return { text, parts: [{ type: 'text', text }, ...images] }
}

export const renderCall = (result: McpCallResult): RenderedResult =>
  renderContent(result.structuredContent ?? result.content)

export const cappedOf = (text: string): string =>
  text.length > MAX_MODEL_TEXT_CHARACTERS
    ? `${text.slice(0, MAX_MODEL_TEXT_CHARACTERS)}\n[Only the first ${MAX_MODEL_TEXT_CHARACTERS} of ${text.length} characters are shown.]`
    : text

const withoutInlineData = (block: unknown): unknown => {
  if (!isRecord(block) || imageBlockOf(block) === undefined) return block
  const { data: _data, ...rest } = block
  return { ...rest, withheld: true }
}

export const contentWithoutPictureData = (raw: unknown): unknown =>
  Array.isArray(raw) ? raw.map(withoutInlineData) : raw
