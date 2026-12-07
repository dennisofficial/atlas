import { describe, expect, it } from 'bun:test'

import { keptThroughCompaction } from '../../compaction/disposition'
import { recordEventSchema } from '../../record/event'
import { toCallId } from '../ids'
import { ERewindDisposition, rewindDisposition } from '../rewind-disposition'
import { eventBodySchema } from '../schema'

const storedReview = {
  type: 'code-quality-reviewed',
  callId: 'call-1',
  workspaceNamespace: '/w',
  path: 'a.ts',
  beforeHash: null,
  afterHash: 'h',
  status: 'completed',
  assessments: [
    {
      policyId: 'single-responsibility',
      policyVersion: '1',
      scopeId: 'scope-1',
      status: 'completed',
      impact: 'introduced',
      currentConcernProbability: 0.9,
      transition: 'introduce',
      evidenceIds: [],
      rawAnswers: {},
    },
  ],
  findings: [],
  durationMs: 12,
  requestedModel: 'jev',
  resolvedModel: 'jev',
}

const envelope = {
  id: 'event-1',
  seq: 1,
  threadId: 'thread-1',
  runId: 'run-1',
  depth: 0,
  at: '2026-12-01T00:00:00.000Z',
  epoch: 0,
  prevHash: 'a'.repeat(64),
}

describe('a stored code-quality-reviewed event from before the review was removed', () => {
  it('parses as an event body and keeps its payload untouched', () => {
    expect<unknown>(eventBodySchema.parse(storedReview)).toEqual(storedReview)
  })

  it('still parses as a stored record', () => {
    expect(recordEventSchema.safeParse({ ...envelope, ...storedReview }).success).toBe(true)
  })

  it('keeps the compaction and rewind dispositions it had', () => {
    expect(rewindDisposition('code-quality-reviewed')).toBe(ERewindDisposition.Discard)
    expect(keptThroughCompaction('code-quality-reviewed')).toBe(true)
  })
})

describe('a stored tool-result that carries quality reviews', () => {
  it('parses and keeps the reviews as opaque data', () => {
    const stored = {
      type: 'tool-result',
      callId: 'call-1',
      name: 'write',
      output: 'ok',
      qualityReviews: [storedReview],
    }
    expect<unknown>(eventBodySchema.parse(stored)).toEqual({
      type: 'tool-result',
      callId: toCallId('call-1'),
      name: 'write',
      output: 'ok',
      qualityReviews: [storedReview],
    })
    expect(recordEventSchema.safeParse({ ...envelope, ...stored }).success).toBe(true)
  })
})
