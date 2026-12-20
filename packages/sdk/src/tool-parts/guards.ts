import { editInputSchema } from '@dltech/atlas-tools/edit'
import { globInputSchema } from '@dltech/atlas-tools/glob'
import { grepInputSchema } from '@dltech/atlas-tools/grep'
import { multiEditInputSchema } from '@dltech/atlas-tools/multi-edit'
import { readInputSchema } from '@dltech/atlas-tools/read'
import { writeInputSchema } from '@dltech/atlas-tools/write'
import { webFetchInputSchema, webSearchInputSchema } from '@dltech/atlas-plugin-web/pod'
import { z } from 'zod'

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
import type {
  AnyToolEventOf,
  ToolEventOf,
  ToolFailureOf,
  ToolName,
  ToolPartOf,
  ToolPartOfState,
  ToolPartState,
} from './types'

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

const APPROVAL_STATES: ReadonlySet<string> = new Set([
  'approval-requested',
  'approval-responded',
  'output-denied',
])

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const knownName = (name: string): name is ToolName => Object.hasOwn(INPUT_SCHEMAS, name)

const inputFits = (schema: z.ZodType | undefined, input: unknown): boolean => {
  if (schema === undefined) return true
  const parsed = schema.safeParse(input)
  if (!parsed.success) return false
  if (isRecord(input) && isRecord(parsed.data)) Object.assign(input, parsed.data)
  return true
}

const partialInputFits = (schema: z.ZodType | undefined, input: unknown): boolean => {
  if (input === undefined) return true
  if (!isRecord(input)) return false
  if (schema === undefined) return true
  if (!(schema instanceof z.ZodObject)) return schema.safeParse(input).success
  const shape = schema.shape as Record<string, z.ZodType>
  for (const [key, value] of Object.entries(input)) {
    if (!Object.hasOwn(shape, key)) return false
    const field = shape[key]
    if (field !== undefined && !field.safeParse(value).success) return false
  }
  return true
}

const outputFits = (schema: z.ZodType | undefined, output: unknown): boolean =>
  schema === undefined || schema.safeParse(output).success

const MODEL_TEXT_TOOLS: ReadonlySet<ToolName> = new Set([
  'bash',
  'read',
  'write',
  'edit',
  'multi_edit',
  'grep',
  'glob',
])

const carriesModelText = (name: ToolName): boolean => MODEL_TEXT_TOOLS.has(name)

const modelTextFits = (name: ToolName, output: unknown): boolean => {
  if (!carriesModelText(name) || !isRecord(output)) return true
  const modelText = output['modelText']
  return modelText === undefined || typeof modelText === 'string'
}

const outputFitsFor = (name: ToolName, output: unknown): boolean =>
  outputFits(OUTPUT_SCHEMAS[name], output) && modelTextFits(name, output)

const approvalFits = (part: Record<string, unknown>): boolean => {
  const approval = part['approval']
  return isRecord(approval) && typeof approval['id'] === 'string'
}

const partNameOf = (part: Record<string, unknown>): string | undefined => {
  const type = part['type']
  if (typeof type !== 'string') return undefined
  if (type === 'dynamic-tool')
    return typeof part['toolName'] === 'string' ? part['toolName'] : undefined
  return type.startsWith('tool-') ? type.slice('tool-'.length) : undefined
}

export function isToolPart<K extends ToolName, S extends ToolPartState>(
  part: unknown,
  name: K,
  options: { state: S },
): part is ToolPartOfState<K, S>
export function isToolPart<K extends ToolName>(part: unknown, name: K): part is ToolPartOf<K>
export function isToolPart(
  part: unknown,
  name: ToolName,
  options: { state?: ToolPartState | undefined } = {},
): boolean {
  if (!isRecord(part)) return false
  if (partNameOf(part) !== name) return false
  if (typeof part['toolCallId'] !== 'string') return false
  const state = part['state']
  if (typeof state !== 'string' || !PART_STATES.has(state)) return false
  if (options.state !== undefined && state !== options.state) return false
  const inputSchema = INPUT_SCHEMAS[name]
  if (state === 'input-streaming') return partialInputFits(inputSchema, part['input'])
  if (state === 'output-error') {
    if (typeof part['errorText'] !== 'string') return false
    return part['input'] === undefined || inputFits(inputSchema, part['input'])
  }
  if (APPROVAL_STATES.has(state) && !approvalFits(part)) return false
  if (part['input'] === undefined || !inputFits(inputSchema, part['input'])) return false
  if (state !== 'output-available') return true
  if (part['output'] === undefined) return false
  return outputFitsFor(name, part['output'])
}

const rowOf = (value: unknown): Record<string, unknown> | undefined => {
  if (!isRecord(value)) return undefined
  const nested = value['event']
  return isRecord(nested) && typeof nested['type'] === 'string' ? nested : value
}

const toolRowFits = (row: Record<string, unknown>, name: ToolName): boolean => {
  if (row['name'] !== name) return false
  if (typeof row['callId'] !== 'string') return false
  return knownName(name)
}

export const isToolEvent = <K extends ToolName>(
  event: unknown,
  name: K,
): event is ToolEventOf<K> => {
  if (!isRecord(event)) return false
  if (!toolRowFits(event, name)) return false
  if (event['type'] === 'tool-called') return inputFits(INPUT_SCHEMAS[name], event['input'])
  if (event['type'] !== 'tool-result') return false
  if (event['error'] !== undefined) return false
  return outputFitsFor(name, event['output'])
}

export const isToolFailure = <K extends ToolName>(
  event: unknown,
  name: K,
): event is ToolFailureOf<K> => {
  if (!isRecord(event)) return false
  if (!toolRowFits(event, name)) return false
  if (event['type'] !== 'tool-result') return false
  const error = event['error']
  return isRecord(error) && typeof error['message'] === 'string'
}

/** The stored tool row inside a legacy `{ type: 'event', event }` envelope, or the row itself. */
export const toolEventOf = <K extends ToolName>(
  event: unknown,
  name: K,
): AnyToolEventOf<K> | undefined => {
  const row = rowOf(event)
  if (row === undefined) return undefined
  if (isToolEvent(row, name)) return row
  if (isToolFailure(row, name)) return row
  return undefined
}
