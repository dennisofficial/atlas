import { describe, expect, it } from 'bun:test'

import { decodeVisibility } from '../stored-event'

const span = {
  createdAt: 9,
  fromSeq: 1,
  throughSeq: 4,
  keepSurvivors: true,
  keepTurns: false,
}

describe('decodeVisibility', () => {
  it('reads a row written before a span could keep an earlier summary', () => {
    expect(decodeVisibility(JSON.stringify({ spans: [span] }))).toEqual({ spans: [span] })
  })

  it('keeps the summary a span holds in view', () => {
    const keeping = { ...span, keepSummaries: true }

    expect(decodeVisibility(JSON.stringify({ spans: [keeping] }))).toEqual({ spans: [keeping] })
  })

  it('ignores a field a newer host wrote and this one does not know', () => {
    const unknown = { ...span, keepSomethingElse: true }

    expect(decodeVisibility(JSON.stringify({ spans: [unknown] }))).toEqual({ spans: [span] })
  })
})
