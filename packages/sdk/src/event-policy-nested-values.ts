import { WITHHELD_ERROR_TEXT } from './event-policy-types'

/** The flags each nested projection reads. A projector never sees the whole policy. */
export type NestedContext = {
  keepErrorText: boolean
  keepAssistantText: boolean
  keepPaths: boolean
}

export type Projector = (value: never, context: NestedContext) => unknown

export type Obj = Record<string, unknown>

export const recordOf = (value: unknown): Obj | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Obj) : undefined

export const scalarOf = <T extends object>(
  value: unknown,
  keys: readonly (keyof T & string)[],
): Obj => {
  const record = recordOf(value)
  const out: Obj = {}
  if (record === undefined) return out
  for (const key of keys) {
    const item = record[key]
    if (item !== undefined) out[key] = item
  }
  return out
}

export const textOf = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined

export const stringsOf = (value: unknown): readonly string[] | undefined =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : undefined

export const pathOf = (value: unknown, context: NestedContext): string | undefined =>
  context.keepPaths ? textOf(value) : undefined

export const errorTextOf = (value: unknown, context: NestedContext): string | undefined =>
  context.keepErrorText ? textOf(value) : WITHHELD_ERROR_TEXT

export const assistantTextOf = (value: unknown, context: NestedContext): string | undefined =>
  context.keepAssistantText ? textOf(value) : undefined
