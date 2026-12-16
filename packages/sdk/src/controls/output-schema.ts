import { z } from 'zod'

import { SdkOutputError } from './errors'

const FENCED = /```(?:json)?\s*([\s\S]*?)```/

const instructionsOf = (schema: z.ZodType): string =>
  [
    'When the work is finished, reply with one JSON value and nothing else: no prose before or after it, and no markdown fence.',
    'The value must validate against this JSON Schema:',
    JSON.stringify(z.toJSONSchema(schema, { io: 'output' })),
    'You can still call tools while working. Send the JSON reply only as the final message of the turn.',
  ].join('\n')

export const withOutputInstructions = (
  prompt: string | undefined,
  schema: z.ZodType,
): string | undefined => {
  const instructions = instructionsOf(schema)
  return prompt === undefined ? instructions : `${prompt}\n\n${instructions}`
}

const candidatesOf = (text: string): readonly string[] => {
  const trimmed = text.trim()
  const fenced = FENCED.exec(trimmed)?.[1]?.trim()
  return fenced === undefined || fenced === trimmed ? [trimmed] : [trimmed, fenced]
}

const parsedOf = (text: string): unknown => {
  for (const candidate of candidatesOf(text)) {
    try {
      return JSON.parse(candidate)
    } catch {}
  }
  return undefined
}

export const parseOutput = <T>(schema: z.ZodType<T>, text: string): T => {
  const parsed = parsedOf(text)
  if (parsed === undefined) {
    throw new SdkOutputError({ text, issues: [`the reply is not JSON: ${text.slice(0, 200)}`] })
  }
  const checked = schema.safeParse(parsed)
  if (!checked.success) {
    throw new SdkOutputError({
      text,
      issues: checked.error.issues.map(
        (issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`,
      ),
    })
  }
  return checked.data
}
