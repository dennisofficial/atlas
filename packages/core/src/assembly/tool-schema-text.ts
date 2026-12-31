import { z } from 'zod'

import type { ToolDeclaration } from '../tools/tool'

const textOfSchema = new WeakMap<object, string>()

const serialised = (tool: ToolDeclaration): string => {
  try {
    const schema = tool.jsonSchema ?? z.toJSONSchema(tool.inputSchema, { io: 'input' })
    return JSON.stringify(schema) ?? ''
  } catch {
    return ''
  }
}

export const toolSchemaTextOf = (tool: ToolDeclaration): string => {
  const schema = tool.jsonSchema ?? tool.inputSchema
  if (typeof schema !== 'object' || schema === null) return serialised(tool)
  const known = textOfSchema.get(schema)
  if (known !== undefined) return known
  const text = serialised(tool)
  textOfSchema.set(schema, text)
  return text
}
