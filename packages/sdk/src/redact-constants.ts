import { eventBodySchema, runFailureSchema } from '@dltech/atlas-core'
import type { z } from 'zod'

type SchemaDef = {
  type: string
  innerType?: z.ZodType | undefined
  element?: z.ZodType | undefined
  valueType?: z.ZodType | undefined
  options?: readonly z.ZodType[] | undefined
  values?: readonly unknown[] | undefined
  entries?: Readonly<Record<string, unknown>> | undefined
}

/** A fixed field and the values its schema allows, so only a real protocol value is kept. */
export type ProtocolConstants = ReadonlyMap<string, ReadonlySet<unknown>>

const defOf = (schema: z.ZodType): SchemaDef => schema.def as unknown as SchemaDef

const WRAPPERS: ReadonlySet<string> = new Set([
  'optional',
  'nullable',
  'default',
  'catch',
  'branded',
  'readonly',
])

const fixedValuesOf = (schema: z.ZodType): ReadonlySet<unknown> | undefined => {
  const def = defOf(schema)
  if (def.type === 'literal') return new Set(def.values ?? [])
  if (def.type === 'enum') return new Set(Object.values(def.entries ?? {}))
  return def.innerType === undefined ? undefined : fixedValuesOf(def.innerType)
}

const collect = (schema: z.ZodType, constants: Map<string, Set<unknown>>): void => {
  const def = defOf(schema)
  if (WRAPPERS.has(def.type)) {
    if (def.innerType !== undefined) collect(def.innerType, constants)
    return
  }
  if (def.type === 'array' || def.type === 'record') {
    if (def.element !== undefined) collect(def.element, constants)
    if (def.valueType !== undefined) collect(def.valueType, constants)
    return
  }
  if (def.type === 'union') {
    for (const option of def.options ?? []) collect(option, constants)
    return
  }
  if (def.type !== 'object') return
  for (const [key, child] of Object.entries((schema as z.ZodObject).shape)) {
    const fixed = fixedValuesOf(child)
    if (fixed === undefined) {
      collect(child, constants)
      continue
    }
    const values = constants.get(key) ?? new Set<unknown>()
    for (const value of fixed) values.add(value)
    constants.set(key, values)
  }
}

const constantsOfSchema = (schema: z.ZodType): ProtocolConstants => {
  const constants = new Map<string, Set<unknown>>()
  collect(schema, constants)
  return constants
}

const typeOfOption = (option: z.ZodType): string | undefined => {
  const typeSchema = (option as z.ZodObject).shape['type']
  if (typeSchema === undefined) return undefined
  const value = defOf(typeSchema).values?.[0]
  return typeof value === 'string' ? value : undefined
}

const build = (): ReadonlyMap<string, ProtocolConstants> => {
  const map = new Map<string, ProtocolConstants>()
  for (const option of defOf(eventBodySchema).options ?? []) {
    const type = typeOfOption(option)
    if (type === undefined) continue
    map.set(type, constantsOfSchema(option))
  }
  return map
}

const EMPTY: ProtocolConstants = new Map()

/** The fixed field values of one event body kind: a discriminator, a finish reason, a status. */
export const PROTOCOL_CONSTANTS: ReadonlyMap<string, ProtocolConstants> = build()

export const protocolConstantsOf = (type: string): ProtocolConstants =>
  PROTOCOL_CONSTANTS.get(type) ?? EMPTY

/** The fixed fields of a run failure: its kind. */
export const FAILURE_CONSTANTS: ProtocolConstants = constantsOfSchema(runFailureSchema)

/** An assistant part's only fixed field is its type. */
export const PART_CONSTANTS: ProtocolConstants = new Map([['type', new Set(['text', 'reasoning'])]])
