import { describe, expect, it } from 'bun:test'

import { isVisible, type VisibilityState } from '@dltech/atlas-core'
import { z } from 'zod'

import { decodeVisibility } from '../stored-event'

const span = {
  createdAt: 9,
  fromSeq: 1,
  throughSeq: 4,
  keepSurvivors: true,
  keepTurns: false,
}

const oldSpanSchema = z.object({
  createdAt: z.number().int(),
  fromSeq: z.number().int(),
  throughSeq: z.number().int(),
  keepSurvivors: z.boolean(),
  keepTurns: z.boolean().default(false),
  keepSummaries: z.boolean().optional(),
})

const oldVisibilitySchema = z.object({ spans: z.array(oldSpanSchema) })

const marker = { seq: 3, type: 'history-summarised' as const }

const pieces: VisibilityState = {
  spans: [
    { createdAt: 3, fromSeq: 1, throughSeq: 1, keepSurvivors: true, keepTurns: false },
    { createdAt: 5, fromSeq: 1, throughSeq: 2, keepSurvivors: true, keepTurns: false },
    { createdAt: 5, fromSeq: 4, throughSeq: 4, keepSurvivors: true, keepTurns: false },
  ],
}

describe('decodeVisibility', () => {
  it('reads a row written before a span could keep an earlier summary', () => {
    expect(decodeVisibility(JSON.stringify({ spans: [span] }))).toEqual({ spans: [span] })
  })

  it('drops the field an older row used to keep an earlier summary', () => {
    const keeping = { ...span, keepSummaries: true }

    expect(decodeVisibility(JSON.stringify({ spans: [keeping] }))).toEqual({ spans: [span] })
  })

  it('ignores a field a newer host wrote and this one does not know', () => {
    const unknown = { ...span, keepSomethingElse: true }

    expect(decodeVisibility(JSON.stringify({ spans: [unknown] }))).toEqual({ spans: [span] })
  })

  it('survives a host that decodes and appends with the rules from before the span split', () => {
    const old = oldVisibilitySchema.parse(JSON.parse(JSON.stringify(pieces)))
    const plain = { seq: 6, type: 'user-said' as const }
    const state = decodeVisibility(JSON.stringify({ spans: old.spans }))

    expect(isVisible(state, marker)).toBe(true)
    expect(isVisible(state, plain)).toBe(true)
  })
})
