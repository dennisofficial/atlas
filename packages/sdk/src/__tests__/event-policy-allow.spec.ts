import { describe, expect, test } from 'bun:test'
import { CORE_EVENT_TYPES, RECORD_ONLY_TYPES } from '@dltech/atlas-core'

import type { AgentEvent } from '../events'
import { applyEventPolicy, applyEventPolicyToRows } from '../event-policy'
import { allowedFieldsOf, ALLOWED_TYPES, USER_CONTENT_FIELDS } from '../event-policy-fields'
import { PHI, rowOf, wrapped } from './event-policy-fixture'

const GOVERNED = [
  'input',
  'output',
  'modelText',
  'modelParts',
  'envelopeBody',
  'request',
  'editedInput',
  'content',
  'tail',
  'lines',
  'text',
  'parts',
  'command',
  'draft',
  'summary',
  'handoff',
  'instructions',
  'value',
  'details',
  'body',
  'diffHunk',
  'message',
  'failureCause',
  'attachments',
]

describe('the allowlist covers every kind the SDK emits or stores', () => {
  test('every core event type has an entry', () => {
    const missing = [...CORE_EVENT_TYPES].filter((type) => !ALLOWED_TYPES.includes(type))
    expect(missing).toEqual([])
  })

  test('every record-only type has an entry', () => {
    const missing = [...RECORD_ONLY_TYPES].filter((type) => !ALLOWED_TYPES.includes(type))
    expect(missing).toEqual([])
  })

  test('no entry can pass tool data, user text or reasoning', () => {
    const leaks = ALLOWED_TYPES.flatMap((type) =>
      allowedFieldsOf(type)
        .filter((field) => GOVERNED.includes(field) || USER_CONTENT_FIELDS.includes(field))
        .map((field) => `${type}.${field}`),
    )
    expect(leaks).toEqual([])
  })

  test('every entry lists at least the type', () => {
    expect(ALLOWED_TYPES.filter((type) => allowedFieldsOf(type).length === 0)).toEqual([])
  })

  test('a failure payload is never copied verbatim', () => {
    for (const type of ['run-failed', 'agent-ended']) {
      expect(allowedFieldsOf(type)).not.toContain('failure')
      expect(allowedFieldsOf(type)).not.toContain('failureCause')
    }
  })
})

describe('an unknown kind is reduced to its type and its stamp', () => {
  test('a row keeps its envelope and loses every payload field', () => {
    const row = rowOf({ type: 'plugin-invented', content: PHI, nested: { text: PHI } })
    const [outward] = applyEventPolicyToRows({ rows: [row], policy: {} })
    expect(JSON.stringify(outward)).not.toContain(PHI)
    expect(outward).toMatchObject({ type: 'plugin-invented', id: 'e1', seq: 1, threadId: 't1' })
    expect(Object.keys(outward ?? {})).toEqual([
      'id',
      'seq',
      'threadId',
      'runId',
      'depth',
      'at',
      'epoch',
      'prevHash',
      'type',
    ])
  })

  test('a live event keeps only its type', () => {
    const event = { type: 'invented', payload: PHI } as unknown as AgentEvent
    expect(applyEventPolicy({})(event)).toEqual([{ type: 'invented' } as unknown as AgentEvent])
  })

  test('an unknown chunk keeps only its type', () => {
    const event = {
      type: 'chunk',
      key: { runId: 'r1', step: 1, attempt: 0 },
      chunk: { type: 'invented', text: PHI },
    } as unknown as AgentEvent
    const [outward] = applyEventPolicy({})(event)
    expect(JSON.stringify(outward)).not.toContain(PHI)
    expect((outward as { chunk: { type: string } }).chunk).toEqual({ type: 'invented' })
  })
})

describe('the marker survives a wrapped row', () => {
  test('a withheld input keeps its stamp and is marked', () => {
    const event = wrapped(rowOf({ type: 'tool-called', callId: 'c1', name: 'bash', input: PHI }))
    const [outward] = applyEventPolicy({ includeToolInputs: false })(event as AgentEvent)
    expect(JSON.stringify(outward)).not.toContain(PHI)
    expect((outward as unknown as { event: { policy: unknown } }).event.policy).toEqual({
      input: 'withheld',
    })
  })
})
