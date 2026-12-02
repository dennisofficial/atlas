import { describe, expect, it } from 'bun:test'

import { projectedRequestTokens } from '../projected-request'
import { log } from '../../assembly/__tests__/log-fixture'
import { ECompactionAnchor, type EventDraft } from '../../events/body'

const measured = (args: {
  inputTokens: number
  outputTokens: number
  requestChars?: number
}): EventDraft => ({
  type: 'assistant-said',
  parts: [{ type: 'text', text: 'step' }],
  usage: {
    inputTokens: args.inputTokens,
    outputTokens: args.outputTokens,
    ...(args.requestChars === undefined ? {} : { requestChars: args.requestChars }),
  },
})

const rotated = (handoff: string): EventDraft => ({ type: 'rotated', handoff })

const compacted = (): EventDraft => ({
  type: 'history-compacted',
  anchor: ECompactionAnchor.Prefix,
  fromSeq: 1,
  throughSeq: 1,
  summary: 'the opening exchange',
  replaced: 1,
})

describe('projectedRequestTokens', () => {
  it('is null when the thread has no reading', () => {
    expect(
      projectedRequestTokens({
        events: log([{ type: 'user-said', text: 'hi' }]),
        nextRequestChars: 900,
      }),
    ).toBeNull()
  })

  it('scales the next request by the ratio of the latest reading', () => {
    const events = log([measured({ inputTokens: 90, outputTokens: 5, requestChars: 1_800 })])
    expect(projectedRequestTokens({ events, nextRequestChars: 3_600 })).toBe(180)
  })

  it('rounds up to a whole token', () => {
    const events = log([measured({ inputTokens: 1, outputTokens: 0, requestChars: 3 })])
    expect(projectedRequestTokens({ events, nextRequestChars: 5 })).toBe(2)
  })

  it('falls back to the measured total of the newest reading', () => {
    const events = log([measured({ inputTokens: 90, outputTokens: 5 })])
    expect(projectedRequestTokens({ events, nextRequestChars: 3_600 })).toBe(95)
  })

  it('keeps the ratio of a reading from the other side of a rotation', () => {
    const events = log([
      measured({ inputTokens: 90, outputTokens: 5, requestChars: 1_800 }),
      rotated('the brief'),
    ])
    expect(projectedRequestTokens({ events, nextRequestChars: 3_600 })).toBe(180)
  })

  it('is null when the only reading predates a rotation and carries no request size', () => {
    const events = log([measured({ inputTokens: 955, outputTokens: 5 }), rotated('the brief')])
    expect(projectedRequestTokens({ events, nextRequestChars: 1 })).toBeNull()
  })

  it('treats a compaction as relief for the measured fallback', () => {
    const events = log([measured({ inputTokens: 955, outputTokens: 5 }), compacted()])
    expect(projectedRequestTokens({ events, nextRequestChars: 1 })).toBeNull()
  })

  it('falls back only to a reading newer than the relief', () => {
    const events = log([
      measured({ inputTokens: 955, outputTokens: 5 }),
      rotated('the brief'),
      measured({ inputTokens: 40, outputTokens: 2 }),
    ])
    expect(projectedRequestTokens({ events, nextRequestChars: 1 })).toBe(42)
  })
})
