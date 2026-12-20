import type { Tool, ToolSet } from 'ai'
import { z, type ZodType } from 'zod'

import {
  EToolEffect,
  isRecord,
  TOUCHES_PATHS_IT_CANNOT_NAME,
  ToolDefinition,
  type PathFieldClaim,
  type ToolInvocation,
  type ToolOutcome,
} from '@dltech/atlas-core'

const isZodSchema = (value: unknown): value is ZodType =>
  isRecord(value) && typeof value['safeParse'] === 'function'

const looksLikeJsonSchema = (value: unknown): boolean =>
  isRecord(value) &&
  !('~standard' in value) &&
  ('type' in value || 'properties' in value || '$schema' in value || 'anyOf' in value)

const inputSchemaOf = (schema: unknown): ZodType => (isZodSchema(schema) ? schema : z.unknown())

const jsonSchemaOf = (schema: unknown): unknown =>
  isZodSchema(schema) ? undefined : looksLikeJsonSchema(schema) ? schema : undefined

const descriptionOf = (tool: Tool): string => {
  const description = tool.description
  if (description === undefined) return ''
  return typeof description === 'string' ? description : description({ context: undefined })
}

const resultOf = (value: unknown): { modelText: string; output: unknown } => {
  if (typeof value === 'string') return { modelText: value, output: value }
  try {
    return { modelText: JSON.stringify(value), output: value }
  } catch {
    return { modelText: String(value), output: value }
  }
}

const modelTextOf = async (args: {
  tool: Tool
  value: unknown
  input: unknown
  toolCallId: string
}): Promise<string> => {
  const toModelOutput = args.tool.toModelOutput
  if (toModelOutput === undefined) return resultOf(args.value).modelText
  const converted = await toModelOutput({
    toolCallId: args.toolCallId,
    input: args.input,
    output: args.value,
  })
  if (converted.type === 'text' || converted.type === 'error-text') return converted.value
  if (converted.type === 'json' || converted.type === 'error-json')
    return resultOf(converted.value).modelText
  if (converted.type === 'content')
    return converted.value
      .filter((part) => part.type === 'text')
      .map((part) => part.text)
      .join('')
  return ''
}

const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

class AiSdkToolDefinition extends ToolDefinition {
  readonly name: string
  readonly description: string
  readonly effect = EToolEffect.Destructive
  readonly inputSchema: ZodType
  override readonly pathFields: PathFieldClaim = TOUCHES_PATHS_IT_CANNOT_NAME
  readonly jsonSchema: unknown
  private readonly tool: Tool

  constructor(args: { name: string; tool: Tool }) {
    super()
    this.name = args.name
    this.tool = args.tool
    this.description = descriptionOf(args.tool)
    this.inputSchema = inputSchemaOf(args.tool.inputSchema)
    this.jsonSchema = jsonSchemaOf(args.tool.inputSchema)
  }

  override async invoke(args: ToolInvocation): Promise<ToolOutcome> {
    const execute = this.tool.execute
    if (execute === undefined) {
      return { ok: false, reason: `${this.name} has no execute function` }
    }

    try {
      const value = await execute(args.input, {
        toolCallId: args.idempotencyKey,
        abortSignal: args.signal,
        messages: [],
        context: undefined,
      })
      const modelText = await modelTextOf({
        tool: this.tool,
        value,
        input: args.input,
        toolCallId: args.idempotencyKey,
      })
      return { ok: true, output: value, modelText }
    } catch (error) {
      return { ok: false, reason: reasonOf(error) }
    }
  }
}

/** Adapt one AI SDK tool under the name the model calls. */
export const aiSdkToolDefinition = (args: { name: string; tool: Tool }): ToolDefinition =>
  new AiSdkToolDefinition(args)

/** Adapt the caller's tools: an AI SDK `ToolSet` record, or the SDK's own definitions. */
export const toolDefinitionsOf = (
  tools: ToolSet | readonly ToolDefinition[] | undefined,
): readonly ToolDefinition[] => {
  if (tools === undefined) return []
  if (Array.isArray(tools)) return tools
  return Object.entries(tools).map(([name, tool]) => aiSdkToolDefinition({ name, tool }))
}
