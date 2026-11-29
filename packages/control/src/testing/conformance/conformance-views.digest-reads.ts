import { beforeEach, describe, expect, it } from 'bun:test'
import {
  ESessionStatus,
  ETurnCause,
  ETurnEndedBy,
  ETurnOutcome,
  toCallId,
  type RecordEventBody,
} from '@dltech/atlas-core'

import type { MarkReadSnapshot } from '../../digest-reads'
import type { ConformanceParams } from './conformance'
import { branches, prStateOf } from './conformance-views.fixture'
import {
  appendBodies,
  makeHarness,
  said,
  seedGranted,
  SESSION,
  USER,
  type Harness,
} from './support'

const TURN_STARTED: RecordEventBody = {
  type: 'turn-started',
  turnId: 'turn-1',
  cause: ETurnCause.Input,
}

const TURN_ENDED: RecordEventBody = {
  type: 'turn-ended',
  turnId: 'turn-1',
  outcome: ETurnOutcome.Completed,
  by: ETurnEndedBy.Agent,
}

const PARKED: RecordEventBody = { type: 'tool-parked', callId: toCallId('c1'), name: 'ask' }

export function describeControlPlaneDigestReads(params: ConformanceParams): void {
  describe(`ControlPlane narrow digest reads (${params.name})`, () => {
    let harness: Harness
    let epoch: number

    beforeEach(async () => {
      await params.reset()
      harness = makeHarness(params.makeStore())
      epoch = await seedGranted(harness)
    })

    const viaDigest = async (): Promise<MarkReadSnapshot> => {
      const [digest] = await harness.plane.listSessionDigests({
        userId: USER,
        sessionId: SESSION,
        limit: 1,
        withView: true,
      })
      if (digest === undefined) throw new Error('no digest')
      const status = digest.view?.status.state
      return {
        readSeq: digest.readSeq,
        lastTurnSeq: digest.lastTurn?.seq ?? null,
        headSeq: digest.headSeq,
        waiting:
          status === ESessionStatus.WaitingForOperator ||
          status === ESessionStatus.WaitingForCredentials,
      }
    }

    const expectSameAsDigest = async (): Promise<MarkReadSnapshot | undefined> => {
      const snapshot = await harness.plane.readMarkReadSnapshot({ sessionId: SESSION })
      expect(snapshot).toEqual(await viaDigest())
      return snapshot
    }

    it('reads the mark-read facts of a session with an empty log', async () => {
      const snapshot = await expectSameAsDigest()
      expect(snapshot?.lastTurnSeq).toBeNull()
    })

    it('reads the head, the last turn end and a working session', async () => {
      await appendBodies({ harness, epoch, bodies: [said('a'), TURN_STARTED] })
      expect((await expectSameAsDigest())?.waiting).toBe(false)
      await appendBodies({ harness, epoch, bodies: [TURN_ENDED] })
      const ended = await expectSameAsDigest()
      expect(ended?.lastTurnSeq).toBe(ended?.headSeq)
    })

    it('reports a parked tool as waiting', async () => {
      await appendBodies({ harness, epoch, bodies: [said('a'), TURN_STARTED, PARKED] })
      expect((await expectSameAsDigest())?.waiting).toBe(true)
    })

    it('keeps the read seq and a queued operator message in step with the digest', async () => {
      await appendBodies({ harness, epoch, bodies: [said('a'), TURN_STARTED, TURN_ENDED] })
      await harness.plane.post({
        sessionId: SESSION,
        kind: 'message',
        payload: JSON.stringify({ text: 'queued', via: 'operator' }),
      })
      await expectSameAsDigest()
      await harness.plane.markSessionRead({ sessionId: SESSION, seq: 2 })
      expect((await expectSameAsDigest())?.readSeq).toBe(2)
    })

    it('reads nothing for an unknown or deleted session', async () => {
      expect(await harness.plane.readMarkReadSnapshot({ sessionId: 'unknown' })).toBeUndefined()
    })

    it('reads the same pull request view as the digest', async () => {
      expect(await harness.plane.readDigestPullRequest({ sessionId: SESSION })).toBeNull()
      const seed = params.seedPrState
      if (seed === undefined) throw new Error('the harness seeds no pull request state')
      await seed(prStateOf({ number: 7, state: 'open', updatedAt: '2026-11-02T12:00:00.000Z' }))
      await appendBodies({ harness, epoch, bodies: [said('a'), branches] })
      const [digest] = await harness.plane.listSessionDigests({
        userId: USER,
        sessionId: SESSION,
        limit: 1,
        withView: true,
      })
      const narrow = await harness.plane.readDigestPullRequest({ sessionId: SESSION })
      expect(narrow).not.toBeNull()
      expect(narrow).toEqual(digest?.view?.pullRequest ?? null)
    })
  })
}
