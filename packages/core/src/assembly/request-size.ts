import { z } from 'zod'

import { ENVELOPE_CONTEXT_TAG } from '../context/envelope'
import type { Message } from '../message/message'
import type { MessagePart, ToolResultOutput, UserContentPart } from '../message/parts'
import type { ToolDeclaration } from '../tools/tool'
import type { Assembled } from './assembled'

const MCP_PREFIX = 'mcp__'
const CONTEXT_SOURCE_PREFIX = `<${ENVELOPE_CONTEXT_TAG} source="`

type Sizes = Record<string, number>

const add = (sizes: Sizes, key: string, chars: number): void => {
  sizes[key] = (sizes[key] ?? 0) + chars
}

const jsonCharsOf = (value: unknown): number => {
  try {
    return JSON.stringify(value)?.length ?? 0
  } catch {
    return 0
  }
}

const outputCharsOf = (output: ToolResultOutput): number => {
  if (output.type === 'text' || output.type === 'error-text') return output.value.length
  if (output.type === 'json' || output.type === 'error-json') return jsonCharsOf(output.value)
  return output.value.reduce(
    (total, part) => total + (part.type === 'text' ? part.text.length : 0),
    0,
  )
}

const partCharsOf = (part: MessagePart): number => {
  if (part.type === 'text' || part.type === 'reasoning') return part.text.length
  if (part.type === 'tool-call') return jsonCharsOf(part.input)
  if (part.type === 'tool-result') return outputCharsOf(part.output)
  return 0
}

const isImage = (part: UserContentPart): boolean =>
  part.type === 'image' ||
  part.type === 'media' ||
  (part.type === 'file' && part.mediaType.startsWith('image/'))

const imageCountOf = (part: MessagePart): number => {
  if (part.type === 'tool-result') {
    if (part.output.type !== 'content') return 0
    return part.output.value.reduce((count, item) => count + (isImage(item) ? 1 : 0), 0)
  }
  if (part.type === 'image' || part.type === 'media' || part.type === 'file') {
    return isImage(part) ? 1 : 0
  }
  return 0
}

const contextSourceOf = (part: MessagePart): string | undefined => {
  if (part.type !== 'text') return undefined
  if (!part.text.startsWith(CONTEXT_SOURCE_PREFIX)) return undefined
  const closing = part.text.indexOf('"', CONTEXT_SOURCE_PREFIX.length)
  return closing === -1 ? undefined : part.text.slice(CONTEXT_SOURCE_PREFIX.length, closing)
}

const mcpServerOf = (toolName: string): string | undefined => {
  if (!toolName.startsWith(MCP_PREFIX)) return undefined
  const rest = toolName.slice(MCP_PREFIX.length)
  const separator = rest.indexOf('__')
  return separator <= 0 ? undefined : rest.slice(0, separator)
}

const schemaCharsOf = (tool: ToolDeclaration): number => {
  try {
    return jsonCharsOf(tool.jsonSchema ?? z.toJSONSchema(tool.inputSchema, { io: 'input' }))
  } catch {
    return 0
  }
}

const messageSizes = (args: { message: Message; sizes: Sizes }): number => {
  let chars = 0
  for (const part of args.message.content) {
    const partChars = partCharsOf(part)
    chars += partChars
    const source = args.message.role === 'user' ? contextSourceOf(part) : undefined
    if (source !== undefined) add(args.sizes, `messages.context.${source}`, partChars)
    if (part.type === 'tool-result') add(args.sizes, 'messages.tool-results', partChars)
    const images = imageCountOf(part)
    if (images > 0) add(args.sizes, 'messages.images.count', images)
  }
  return chars
}

export function requestSizeOf(args: {
  assembled: Assembled
  tools: readonly ToolDeclaration[]
}): Readonly<Record<string, number>> {
  const sizes: Sizes = {}

  let systemChars = 0
  for (const block of args.assembled.system) {
    add(sizes, `system.${block.source ?? 'other'}`, block.text.length)
    for (const part of block.parts ?? []) add(sizes, `system.prompt.${part.id}`, part.chars)
    systemChars += block.text.length
  }

  let toolChars = 0
  for (const tool of args.tools) {
    const server = mcpServerOf(tool.name)
    const key = server === undefined ? 'tools.builtin' : `tools.mcp.${server}`
    const chars = tool.description.length + schemaCharsOf(tool)
    add(sizes, key, chars)
    add(sizes, `${key}.count`, 1)
    toolChars += chars
  }

  let messageChars = 0
  for (const entry of args.assembled.messages) {
    messageChars += messageSizes({ message: entry.message, sizes })
  }
  add(sizes, 'messages', messageChars)

  add(sizes, 'total', systemChars + toolChars + messageChars)
  return sizes
}
