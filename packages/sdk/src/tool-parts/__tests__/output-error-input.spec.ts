import { describe, expect, test } from 'bun:test'

import { toolCallOf } from '../adapter'
import { isToolPart } from '../guards'
import { toolItemOf } from '../item'
import type { ToolPartOf } from '../types'

const partOf = (input: unknown): unknown => ({
  type: 'dynamic-tool',
  toolName: 'read',
  toolCallId: 'c1',
  state: 'output-error',
  input,
  errorText: 'bad input',
})

const pathLengthOf = (part: ToolPartOf<'read'>): number | undefined =>
  part.state === 'output-error' ? part.input?.path.length : undefined

describe('an output-error tool part promises the input its type names', () => {
  test('a partial input is not an output-error part of a known tool', () => {
    const value = partOf({})
    expect(isToolPart(value, 'read')).toBe(false)
  })

  test('a complete input is an output-error part, so the path is readable', () => {
    const value = partOf({ path: 'a.ts' })
    expect(isToolPart(value, 'read')).toBe(true)
    if (!isToolPart(value, 'read')) throw new Error('not a read part')
    expect(pathLengthOf(value)).toBe(4)
  })

  test('a hidden input, which a stream sends as null, reads as no input', () => {
    const value = partOf(null)
    expect(isToolPart(value, 'read')).toBe(true)
    if (!isToolPart(value, 'read')) throw new Error('not a read part')
    expect(pathLengthOf(value)).toBeUndefined()
    expect(toolCallOf(value)?.input).toBeUndefined()
    expect(toolItemOf(value)).not.toHaveProperty('input')
  })

  test('an input with a wrongly typed field is rejected', () => {
    expect(isToolPart(partOf({ path: 5 }), 'read')).toBe(false)
  })
})
