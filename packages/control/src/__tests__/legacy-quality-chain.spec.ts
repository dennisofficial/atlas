import { describe, expect, it } from 'bun:test'
import {
  GENESIS_HASH,
  chainEvents,
  chainHash,
  toCallId,
  toRunId,
  toThreadId,
  verifySuffix,
  type RecordEventBody,
} from '@dltech/atlas-core'

import { decodeStoredEvent, toStoredEvent } from '../stored-event'

const storedReview = {
  type: 'code-quality-reviewed' as const,
  callId: 'call-1',
  workspaceNamespace: '/w',
  path: 'a.ts',
  beforeHash: null,
  afterHash: 'h',
  status: 'completed',
  assessments: [{ policyId: 'single-responsibility', scopeId: 'scope-1', rawAnswers: {} }],
  findings: [],
  durationMs: 12,
}

const toolResult = {
  type: 'tool-result' as const,
  callId: toCallId('call-1'),
  name: 'write',
  output: 'ok',
  qualityReviews: [storedReview],
}

const userSaid: RecordEventBody = { type: 'user-said', text: 'next' }

const legacyBodies: RecordEventBody[] = [toolResult, storedReview, userSaid]

describe('a stored chain that holds retired quality payloads', () => {
  const minted = chainEvents({
    threadId: toThreadId('thread-1'),
    runId: toRunId('run-1'),
    epoch: 1,
    at: '2026-12-01T00:00:00.000Z',
    bodies: legacyBodies,
  })
  const stored = minted.map((event) => toStoredEvent({ event, hash: chainHash(event) }))
  const decoded = stored.map((row) => decodeStoredEvent(row))

  it('decodes every record with the hash it was stored under', () => {
    expect(decoded.map(chainHash)).toEqual(stored.map((row) => row.hash))
  })

  it('verifies as an unbroken suffix', () => {
    const last = stored.at(-1)
    expect(verifySuffix({ trusted: { seq: 0, hash: GENESIS_HASH }, events: decoded })).toEqual({
      ok: true,
      head: { seq: 3, hash: last?.hash ?? GENESIS_HASH },
    })
  })
})
