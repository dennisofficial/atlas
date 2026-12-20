import { editInputSchema } from '@dltech/atlas-tools/edit'
import { globInputSchema } from '@dltech/atlas-tools/glob'
import { grepInputSchema } from '@dltech/atlas-tools/grep'
import { multiEditInputSchema } from '@dltech/atlas-tools/multi-edit'
import { readInputSchema } from '@dltech/atlas-tools/read'
import { writeInputSchema } from '@dltech/atlas-tools/write'
import { webFetchInputSchema, webSearchInputSchema } from '@dltech/atlas-plugin-web/pod'
import type { z } from 'zod'

import { bashInputSchema } from '../prebuilt/bash'
import { spawnSchema } from '../sub-agents/spawn-tool'
import {
  agentSpawnOutputSchema,
  bashOutputSchema,
  editOutputSchema,
  globOutputSchema,
  grepOutputSchema,
  readOutputSchema,
  webFetchOutputSchema,
  webSearchOutputSchema,
  writeOutputSchema,
} from './output-schemas'
import type { ToolEventOf, ToolName, ToolPartOf } from './types'

const INPUT_SCHEMAS: Readonly<Record<ToolName, z.ZodType | undefined>> = {
  bash: bashInputSchema,
  read: readInputSchema,
  write: writeInputSchema,
  edit: editInputSchema,
  multi_edit: multiEditInputSchema,
  grep: grepInputSchema,
  glob: globInputSchema,
  web_search: webSearchInputSchema,
  web_fetch: webFetchInputSchema,
  agent_spawn: spawnSchema,
  final_answer: undefined,
}

const OUTPUT_SCHEMAS: Readonly<Record<ToolName, z.ZodType | undefined>> = {
  bash: bashOutputSchema,
  read: readOutputSchema,
  write: writeOutputSchema,
  edit: editOutputSchema,
  multi_edit: editOutputSchema,
  grep: grepOutputSchema,
  glob: globOutputSchema,
  web_search: webSearchOutputSchema,
  web_fetch: webFetchOutputSchema,
  agent_spawn: agentSpawnOutputSchema,
  final_answer: undefined,
}

const PART_STATES: ReadonlySet<string> = new Set([
  'input-streaming',
  'input-available',
  'approval-requested',
  'approval-responded',
  'output-available',
  'output-error',
  'output-denied',
])

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const knownName = (name: string): name is ToolName => Object.hasOwn(INPUT_SCHEMAS, name)

const inputFits = (schema: z.ZodType | undefined, input: unknown): boolean =>
  schema === undefined || schema.safeParse(input).success

const outputFits = (schema: z.ZodType | undefined, output: unknown): boolean =>
  schema === undefined || schema.safeParse(output).success

const partNameOf = (part: Record<string, unknown>): string | undefined => {
  const type = part['type']
  if (typeof type !== 'string') return undefined
  if (type === 'dynamic-tool')
    return typeof part['toolName'] === 'string' ? part['toolName'] : undefined
  return type.startsWith('tool-') ? type.slice('tool-'.length) : undefined
}

export const isToolPart = <K extends ToolName>(part: unknown, name: K): part is ToolPartOf<K> => {
  if (!isRecord(part)) return false
  if (partNameOf(part) !== name) return false
  if (typeof part['toolCallId'] !== 'string') return false
  const state = part['state']
  if (typeof state !== 'string' || !PART_STATES.has(state)) return false
  const input = part['input']
  const inputSchema = INPUT_SCHEMAS[name]
  if (state === 'input-streaming') return input === undefined || isRecord(input)
  if (state === 'output-error') {
    if (typeof part['errorText'] !== 'string') return false
    return input === undefined || inputFits(inputSchema, input)
  }
  if (input === undefined || !inputFits(inputSchema, input)) return false
  if (state !== 'output-available') return true
  if (part['output'] === undefined) return false
  return outputFits(OUTPUT_SCHEMAS[name], part['output'])
}

const rowOf = (value: unknown): Record<string, unknown> | undefined => {
  if (!isRecord(value)) return undefined
  const nested = value['event']
  return isRecord(nested) && typeof nested['type'] === 'string' ? nested : value
}

export const isToolEvent = <K extends ToolName>(
  event: unknown,
  name: K,
): event is ToolEventOf<K> => {
  const row = rowOf(event)
  if (row === undefined || row['name'] !== name) return false
  if (typeof row['callId'] !== 'string') return false
  if (!knownName(name)) return false
  if (row['type'] === 'tool-called') return inputFits(INPUT_SCHEMAS[name], row['input'])
  if (row['type'] !== 'tool-result') return false
  if (row['error'] !== undefined) return true
  return outputFits(OUTPUT_SCHEMAS[name], row['output'])
}
