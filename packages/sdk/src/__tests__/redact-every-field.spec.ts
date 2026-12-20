import { describe, expect, test } from 'bun:test'
import { eventBodySchema } from '@dltech/atlas-core'
import { z } from 'zod'

import { isIdentityKey, NESTED_IDENTITY_KEYS } from '../identity-keys'
import { redactSecrets } from '../redact'
import { redactedBody } from '../redact-drafts'

const TOKEN = 'private-field-token'

type Json = Record<string, unknown>

const schemaJson = z.toJSONSchema(eventBodySchema, {
  io: 'output',
  unrepresentable: 'any',
}) as Json

const definitions = (schemaJson['$defs'] ?? {}) as Record<string, Json>

const resolved = (node: Json): Json => {
  const ref = node['$ref']
  if (typeof ref !== 'string') return node
  return resolved(definitions[ref.split('/').pop() ?? ''] as Json)
}

const valueOf = (raw: Json): unknown => {
  const node = resolved(raw)
  const alternatives = (node['oneOf'] ?? node['anyOf']) as Json[] | undefined
  if (alternatives !== undefined && alternatives.length > 0) return valueOf(alternatives[0] as Json)
  if (node['const'] !== undefined) return node['const']
  if (Array.isArray(node['enum'])) return node['enum'][0]
  const types = Array.isArray(node['type']) ? (node['type'] as string[]) : [String(node['type'])]
  if (types.includes('object')) {
    const properties = (node['properties'] ?? {}) as Record<string, Json>
    const required = (node['required'] ?? Object.keys(properties)) as string[]
    return Object.fromEntries(
      required.flatMap((key) =>
        properties[key] === undefined ? [] : [[key, valueOf(properties[key] as Json)]],
      ),
    )
  }
  if (types.includes('array')) return [valueOf((node['items'] ?? {}) as Json)]
  if (types.includes('string')) return TOKEN
  if (types.includes('number') || types.includes('integer')) return 1
  if (types.includes('boolean')) return true
  if (types.includes('null')) return null
  return {}
}

const bodies = ((schemaJson['oneOf'] ?? schemaJson['anyOf']) as Json[]).map((option) => {
  const entry = resolved(option)
  const body = valueOf(entry) as Record<string, unknown>
  return { type: String(body['type']), body }
})

const pathsOfToken = (value: unknown, path: readonly string[] = []): readonly string[][] => {
  if (value === TOKEN) return [[...path].map(String)]
  if (Array.isArray(value))
    return value.flatMap((item, index) => pathsOfToken(item, [...path, String(index)]))
  if (typeof value !== 'object' || value === null) return []
  return Object.entries(value).flatMap(([key, item]) => pathsOfToken(item, [...path, key]))
}

const keptByKey = (path: readonly string[]): boolean => {
  const key = [...path].reverse().find((segment) => !/^\d+$/.test(segment)) ?? ''
  return NESTED_IDENTITY_KEYS.has(key) || isIdentityKey(key)
}

describe('every event body survives a redactor that empties every string it is given', () => {
  const redact = redactSecrets({ values: [TOKEN], placeholder: '' })

  for (const { type, body } of bodies) {
    test(type, () => {
      const result = redactedBody({ body: body as never, redact })
      expect(eventBodySchema.safeParse(result).success).toBe(true)
      const kept = pathsOfToken(result)
      expect(kept.filter((path) => !keptByKey(path))).toEqual([])
    })
  }
})
