import { describe, expect, it } from 'bun:test'

import {
  EInputKind,
  OPERATOR_TOOL_NAMES,
  operatorAnswerPayloadSchema,
  operatorOutcomeSchema,
  operatorRequestSchema,
} from '../..'

const accepts = (args: {
  schema: { safeParse: (value: unknown) => { success: boolean } }
  value: unknown
}): boolean => args.schema.safeParse(args.value).success

describe('the operator request contract a log and an inbox already hold', () => {
  it('names the inbox kind and the two tools', () => {
    expect(String(EInputKind.OperatorAnswer)).toBe('operator-answer')
    expect(OPERATOR_TOOL_NAMES).toEqual(['operator_input', 'operator_shell_input'])
  })

  it('reads a parked request of either kind', () => {
    const schema = operatorRequestSchema

    expect(accepts({ schema, value: { kind: 'input', prompt: 'code?' } })).toBe(true)
    expect(accepts({ schema, value: { kind: 'shell', prompt: 'code?', shellId: 's1' } })).toBe(true)
    expect(accepts({ schema, value: { kind: 'shell', prompt: 'code?' } })).toBe(false)
    expect(accepts({ schema, value: { kind: 'input', prompt: '' } })).toBe(false)
  })

  it('reads an answer as a sealed value or a cancel, never both', () => {
    const schema = operatorAnswerPayloadSchema

    expect(accepts({ schema, value: { callId: 'c1', sealedValue: 'x' } })).toBe(true)
    expect(accepts({ schema, value: { callId: 'c1', cancel: true } })).toBe(true)
    expect(accepts({ schema, value: { callId: 'c1', cancel: false } })).toBe(false)
    expect(accepts({ schema, value: { callId: 'c1', sealedValue: 'x', cancel: true } })).toBe(false)
  })

  it('reads every outcome a result can record', () => {
    const schema = operatorOutcomeSchema

    for (const outcome of ['delivered', 'cancelled', 'abandoned', 'expired', 'failed'])
      expect(accepts({ schema, value: { outcome } })).toBe(true)
    expect(accepts({ schema, value: { outcome: 'answered' } })).toBe(false)
  })
})
