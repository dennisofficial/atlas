import {
  EToolEffect,
  MCP_TOOL_PREFIX,
  ToolDefinition,
  isRecord,
  type ModelPart,
  type ToolInvocation,
  type ToolOutcome,
} from '@dltech/atlas-core'
import { z } from 'zod'

import { cappedOf, contentWithoutPictureData, renderCall } from './render'

export type McpToolState = { closed: boolean }

export type McpToolEntry = {
  server: string
  tools: Readonly<Record<string, unknown>>
  callTimeoutMs: number
  state: McpToolState
  redact: (text: string) => string
}

type Executable = (
  input: unknown,
  options: {
    toolCallId: string
    messages: readonly unknown[]
    context: undefined
    abortSignal: AbortSignal
  },
) => Promise<unknown>

type Annotations = {
  readOnlyHint?: boolean | undefined
  destructiveHint?: boolean | undefined
}

const executeOf = (tool: unknown): Executable | undefined => {
  if (!isRecord(tool)) return undefined
  const execute = tool['execute']
  if (typeof execute !== 'function') return undefined
  return execute as Executable
}

const annotationsOf = (tool: unknown): Annotations => {
  if (!isRecord(tool)) return {}
  const metadata = tool['metadata']
  if (!isRecord(metadata)) return {}
  const annotations = metadata['annotations']
  if (!isRecord(annotations)) return {}
  return {
    ...(annotations['readOnlyHint'] === true ? { readOnlyHint: true } : {}),
    ...(annotations['destructiveHint'] === true ? { destructiveHint: true } : {}),
  }
}

const effectOf = (tool: unknown): EToolEffect => {
  const annotations = annotationsOf(tool)
  if (annotations.readOnlyHint === true) return EToolEffect.Read
  if (annotations.destructiveHint === true) return EToolEffect.Destructive
  return EToolEffect.Write
}

const descriptionOf = (tool: unknown): string => {
  if (!isRecord(tool)) return ''
  const description = tool['description']
  if (typeof description === 'string') return description
  if (typeof description === 'function') return String(description({ context: undefined }))
  return ''
}

const jsonSchemaOf = (tool: unknown): unknown => {
  if (!isRecord(tool)) return undefined
  const schema = tool['inputSchema']
  return isRecord(schema) ? schema['jsonSchema'] : undefined
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

const failedOf = (reason: string): ToolOutcome => ({ ok: false, reason })

class McpTool extends ToolDefinition {
  readonly name: string
  readonly description: string
  readonly effect: EToolEffect
  readonly inputSchema = z.record(z.string(), z.unknown())
  readonly jsonSchema: unknown
  readonly deferred = true
  private readonly tool: unknown
  private readonly server: string
  private readonly toolName: string
  private readonly entry: McpToolEntry

  constructor(args: { server: string; toolName: string; tool: unknown; entry: McpToolEntry }) {
    super()
    this.server = args.server
    this.toolName = args.toolName
    this.tool = args.tool
    this.entry = args.entry
    this.name = `${MCP_TOOL_PREFIX}${args.server}__${args.toolName}`
    this.description = descriptionOf(args.tool) || this.name
    this.effect = effectOf(args.tool)
    this.jsonSchema = jsonSchemaOf(args.tool)
    if (this.effect === EToolEffect.Read) this.isConcurrencySafe = () => true
  }

  override async invoke(args: ToolInvocation): Promise<ToolOutcome> {
    if (this.entry.state.closed) return failedOf(`the '${this.server}' MCP server is not connected`)
    if (args.signal.aborted) return failedOf('the call was aborted before it started')
    const execute = executeOf(this.tool)
    if (execute === undefined) return failedOf(`the '${this.name}' MCP tool cannot run`)

    const timeout = AbortSignal.timeout(this.entry.callTimeoutMs)
    try {
      const value = await execute(args.input ?? {}, {
        toolCallId: args.idempotencyKey,
        messages: [],
        context: undefined,
        abortSignal: AbortSignal.any([args.signal, timeout]),
      })
      return this.outcomeOf(value)
    } catch (error) {
      if (args.signal.aborted) return failedOf('the call was aborted')
      if (timeout.aborted)
        return failedOf(
          `the '${this.server}' MCP tool '${this.toolName}' did not answer within ${this.entry.callTimeoutMs} ms`,
        )
      const reason = this.entry.redact(messageOf(error))
      return failedOf(`the '${this.server}' MCP server rejected the call: ${reason}`)
    }
  }

  private outcomeOf(value: unknown): ToolOutcome {
    const result = isRecord(value) ? value : { content: value }
    if (
      result['toolResult'] !== undefined &&
      result['content'] === undefined &&
      result['structuredContent'] === undefined
    )
      return failedOf('the tool started a task, which this SDK does not follow')
    const rendered = renderCall(result)
    if (result['isError'] === true) return failedOf(cappedOf(rendered.text))
    const modelText = cappedOf(rendered.text)
    const parts: readonly ModelPart[] = rendered.parts.map((part) =>
      part.type === 'text' ? { ...part, text: modelText } : part,
    )
    return {
      ok: true,
      output: {
        server: this.server,
        tool: this.toolName,
        ...(result['structuredContent'] !== undefined
          ? { structuredContent: result['structuredContent'] }
          : { content: contentWithoutPictureData(result['content']) }),
      },
      modelText,
      ...(parts.length > 0 ? { modelParts: parts } : {}),
    }
  }
}

export const toolsOf = (entries: readonly McpToolEntry[]): readonly ToolDefinition[] => {
  const names = new Set<string>()
  const tools: ToolDefinition[] = []
  for (const entry of entries) {
    for (const [toolName, tool] of Object.entries(entry.tools)) {
      const definition = new McpTool({
        server: entry.server,
        toolName,
        tool,
        entry,
      })
      if (names.has(definition.name))
        throw new Error(`two MCP tools are named '${definition.name}'`)
      names.add(definition.name)
      tools.push(definition)
    }
  }
  return tools
}
