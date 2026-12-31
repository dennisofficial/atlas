import type { MessagePart } from '../message/parts'
import { FNV_OFFSET, FNV_PRIME } from '../services/port'
import type { ToolDeclaration } from '../tools/tool'
import { CACHE_ANCHOR_STRIDE_BLOCKS } from './annotators/cache-breakpoints'
import { ANTHROPIC_PROVIDER_ID } from './annotators/provider-ids'
import type { Assembled, AssembledMessage } from './assembled'
import { toolSchemaTextOf } from './tool-schema-text'

const SEPARATOR = '\u0000'
const CACHE_CONTROL_KEY = 'cacheControl'
const ANCHORS_KEPT = 4
const LAST_SINGLE_UNIT_POINT = 0xffff

const foldInto = (args: { hash: number; text: string }): number => {
  let int32Hash = args.hash | 0
  for (let index = 0; index < args.text.length; index += 1) {
    int32Hash = Math.imul(int32Hash ^ args.text.charCodeAt(index), FNV_PRIME)
  }
  return int32Hash >>> 0
}

const hexOf = (hash: number): string => hash.toString(16).padStart(8, '0')

const fnvHexOf = (text: string): string => {
  let int32Hash = FNV_OFFSET | 0
  for (let index = 0; index < text.length; index += 1) {
    const point = text.codePointAt(index) ?? 0
    if (point > LAST_SINGLE_UNIT_POINT) index += 1
    int32Hash = Math.imul(int32Hash ^ point, FNV_PRIME)
  }
  return hexOf(int32Hash >>> 0)
}

const jsonOf = (value: unknown): string => {
  try {
    return JSON.stringify(value) ?? ''
  } catch {
    return ''
  }
}

const toolTextOf = (tool: ToolDeclaration): string =>
  [tool.name, tool.description, toolSchemaTextOf(tool)].join(SEPARATOR)

const unmarkedPartOf = (part: MessagePart): unknown => {
  const options = part.providerOptions
  const anthropic = options?.[ANTHROPIC_PROVIDER_ID]
  if (options === undefined || anthropic === undefined) return part
  if (!(CACHE_CONTROL_KEY in anthropic)) return part

  const { [CACHE_CONTROL_KEY]: _marker, ...anthropicRest } = anthropic
  const { [ANTHROPIC_PROVIDER_ID]: _anthropic, ...otherProviders } = options
  const unmarked =
    Object.keys(anthropicRest).length === 0
      ? otherProviders
      : { ...otherProviders, [ANTHROPIC_PROVIDER_ID]: anthropicRest }
  const { providerOptions: _options, ...bare } = part
  return Object.keys(unmarked).length === 0 ? bare : { ...bare, providerOptions: unmarked }
}

function messagePrefixHashesOf(
  messages: readonly AssembledMessage[],
): Readonly<Record<string, string>> {
  let hash = FNV_OFFSET
  let blocks = 0
  let head: string | undefined
  const anchors: string[] = []

  for (const entry of messages) {
    if (entry.volatile === true) continue
    const role = entry.message.role
    for (const part of entry.message.content) {
      hash = foldInto({ hash, text: `${SEPARATOR}${jsonOf({ role, part: unmarkedPartOf(part) })}` })
      blocks += 1
      if (blocks % CACHE_ANCHOR_STRIDE_BLOCKS !== 0) continue
      head ??= hexOf(hash)
      anchors.push(`${blocks}:${hexOf(hash)}`)
      if (anchors.length > ANCHORS_KEPT) anchors.shift()
    }
  }

  if (blocks === 0) return {}
  const hashes: Record<string, string> = {
    'messages.head': head ?? hexOf(hash),
    'messages.tail': `${blocks}:${hexOf(hash)}`,
  }
  if (anchors.length > 0) hashes['messages.anchors'] = anchors.join(',')
  return hashes
}

/** One short hash per cacheable request region, so two calls show which region changed. */
export function requestHashesOf(args: {
  assembled: Assembled
  tools: readonly ToolDeclaration[]
}): Readonly<Record<string, string>> {
  const systemTexts = new Map<string, string[]>()
  for (const block of args.assembled.system) {
    const key = `system.${block.source ?? 'other'}`
    systemTexts.set(key, [...(systemTexts.get(key) ?? []), block.text])
  }

  const hashes: Record<string, string> = {}
  for (const [key, texts] of systemTexts) hashes[key] = fnvHexOf(texts.join(SEPARATOR))
  hashes.tools = fnvHexOf(args.tools.map(toolTextOf).join(SEPARATOR))
  hashes.requestOptions = fnvHexOf(jsonOf(args.assembled.requestOptions ?? null))
  return { ...hashes, ...messagePrefixHashesOf(args.assembled.messages) }
}
