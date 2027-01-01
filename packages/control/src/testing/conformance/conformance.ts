import { beforeEach, describe, expect, it } from 'bun:test'
import { canonicalJson, type RecordEventBody, type RecordEvent } from '@dltech/atlas-core'

import type { SessionChange } from '@dltech/atlas-protocol'

import type { ControlStorePort, PrStateRow } from '../../port'
import {
  appendBodies,
  HOLDER_HOST,
  makeHarness,
  mint,
  readAll,
  said,
  seedGranted,
  SESSION,
  THREAD,
  T0,
  createSessionParams,
  type Harness,
} from './support'

export type ConformanceParams = {
  name: string
  makeStore: () => ControlStorePort
  reset: () => Promise<void>
  wakes: (sessionId: string) => Promise<number>
  changes: (sessionId: string) => Promise<SessionChange[]>
  nextHostId: () => Promise<number>
  holdPresence: (hostId: number) => Promise<() => Promise<void>>
  seedPrState?: ((row: PrStateRow) => Promise<void>) | undefined
  seedProject: (project: { projectId: string; name: string }) => Promise<void>
  setBacklogLimit: (params: { projectId: string; limit: number }) => Promise<void>
  backlogChanges: (projectId: string) => Promise<number>
  routineChanges: (projectId: string) => Promise<number>
  forgetSession: (sessionId: string) => Promise<void>
}

const consumed = (inboxId: number): RecordEventBody => ({ type: 'input-consumed', inboxId })

export function describeControlPlaneConformance(params: ConformanceParams): void {
  describe(`ControlPlane conformance (${params.name})`, () => {
    let harness: Harness
    let epoch: number

    beforeEach(async () => {
      await params.reset()
      harness = makeHarness(params.makeStore())
      epoch = await seedGranted(harness)
    })

    const seedTo = async (target: number) => {
      while ((await harness.plane.head({ threadId: THREAD })).seq < target) {
        const seq = (await harness.plane.head({ threadId: THREAD })).seq
        const count = Math.min(50, target - seq)
        await appendBodies({
          harness,
          epoch,
          bodies: Array.from({ length: count }, (_, i) => said(`m${seq + i}`)),
        })
      }
    }

    it('seq-466 interleaving: posts, holder consumes, second writer refused', async () => {
      await seedTo(465)
      const first = await harness.plane.post({
        sessionId: SESSION,
        kind: 'user',
        payload: '{"text":"a","via":"operator"}',
      })
      const second = await harness.plane.post({
        sessionId: SESSION,
        kind: 'user',
        payload: '{"text":"b","via":"operator"}',
      })
      expect([first.inboxId, second.inboxId]).toEqual([1, 2])
      const head = await harness.plane.head({ threadId: THREAD })
      const holder = mint({ bodies: [consumed(1), consumed(2)], epoch, from: head })
      const rival = mint({ bodies: [said('rival')], epoch, from: head })
      const won = await harness.plane.append({ threadId: THREAD, epoch, events: holder })
      expect(won.ok).toBe(true)
      expect(won.head.seq).toBe(467)
      const lost = await harness.plane.append({ threadId: THREAD, epoch, events: rival })
      expect(lost).toMatchObject({ ok: false, refusal: { kind: 'seq-mismatch', expected: 468 } })
      expect(lost.head.seq).toBe(467)
      expect(await harness.plane.readInbox({ sessionId: SESSION, afterId: 0, limit: 10 })).toEqual(
        [],
      )
      expect(await harness.plane.readInboxEntry({ sessionId: SESSION, inboxId: 1 })).toMatchObject({
        consumedSeq: 466,
      })
    })

    it('refuses a write at a stale epoch after the lease moves', async () => {
      const events = mint({ bodies: [said('x')], epoch })
      await harness.plane.grant({ sessionId: SESSION, hostId: 9002 })
      const outcome = await harness.plane.append({ threadId: THREAD, epoch, events })
      expect(outcome).toMatchObject({
        ok: false,
        refusal: { kind: 'stale-epoch', current: epoch + 1 },
      })
      expect(outcome.head.seq).toBe(0)
    })

    it('refuses an append on a session with no lease row', async () => {
      await harness.plane.createSession(
        createSessionParams({ sessionId: 'bare', mainThreadId: 'bare-thread' }),
      )
      const outcome = await harness.plane.append({ threadId: 'bare-thread', epoch: 0, events: [] })
      expect(outcome).toMatchObject({ ok: false, refusal: { kind: 'stale-epoch', current: 0 } })
    })

    it('revoke clears the holder and records wantsHolder', async () => {
      const revoked = await harness.plane.revoke({ sessionId: SESSION, wantsHolder: false })
      expect(revoked).toMatchObject({ epoch: epoch + 1, holderHostId: null, wantsHolder: false })
    })

    it('revoke with an expected epoch refuses a stale epoch and leaves the lease untouched', async () => {
      const stale = await harness.plane.revoke({
        sessionId: SESSION,
        wantsHolder: true,
        epoch: epoch + 1,
      })
      expect(stale).toMatchObject({ ok: false, refusal: { kind: 'stale-epoch', current: epoch } })
      const current = await harness.plane.currentLease({ sessionId: SESSION })
      expect(current.lease.epoch).toBe(epoch)
      expect(current.lease.holderHostId).toBe(HOLDER_HOST)
      const right = await harness.plane.revoke({ sessionId: SESSION, wantsHolder: true, epoch })
      expect(right).toMatchObject({ ok: true, lease: { epoch: epoch + 1, holderHostId: null } })
    })

    it('refuses a tampered or skipped event with hash-mismatch', async () => {
      await appendBodies({ harness, epoch, bodies: [said('a'), said('b')] })
      const head = await harness.plane.head({ threadId: THREAD })
      const [event] = mint({
        bodies: [said('c')],
        epoch,
        from: { ...head, hash: '1'.repeat(64) as typeof head.hash },
      })
      const outcome = await harness.plane.append({ threadId: THREAD, epoch, events: [event] })
      expect(outcome).toMatchObject({ ok: false, refusal: { kind: 'hash-mismatch', atSeq: 3 } })
      const gap = mint({ bodies: [said('c'), said('d')], epoch, from: head }).slice(1)
      const skipped = await harness.plane.append({ threadId: THREAD, epoch, events: gap })
      expect(skipped).toMatchObject({ ok: false, refusal: { kind: 'seq-mismatch', expected: 3 } })
    })

    it('refuses malformed events', async () => {
      const outcome = await harness.plane.append({
        threadId: THREAD,
        epoch,
        events: [{ type: 'user-said', seq: 1 }],
      })
      expect(outcome).toMatchObject({ ok: false, refusal: { kind: 'malformed', atSeq: 1 } })
    })

    it('withdraw boundary: a staged target posts and withdraws in one append, clearing its title', async () => {
      const gone = await harness.plane.post({
        sessionId: SESSION,
        kind: 'message',
        payload: '{"text":"a","via":"operator"}',
      })
      await harness.plane.titleUntitledSession({
        sessionId: SESSION,
        title: 'Build Fix',
        fromInboxId: gone.inboxId,
      })
      const { requestInboxId } = await harness.plane.withdraw({
        sessionId: SESSION,
        inboxId: gone.inboxId,
      })
      expect(requestInboxId).toBeGreaterThan(gone.inboxId)
      const head = await harness.plane.head({ threadId: THREAD })
      const events = mint({
        bodies: [
          {
            type: 'input-posted',
            inboxId: gone.inboxId,
            kind: 'message',
            postedAt: T0,
            text: 'a',
          },
          { type: 'input-withdrawn', inboxId: gone.inboxId, requestInboxId },
        ],
        epoch,
        from: head,
      })
      const outcome = await harness.plane.append({ threadId: THREAD, epoch, events })
      expect(outcome.ok).toBe(true)
      expect((await harness.plane.readSession({ sessionId: SESSION }))?.title).toBeNull()
      expect(await harness.plane.readInbox({ sessionId: SESSION, afterId: 0, limit: 10 })).toEqual(
        [],
      )
      expect(
        await harness.plane.readInboxEntry({ sessionId: SESSION, inboxId: gone.inboxId }),
      ).toBe(undefined)
    })

    it('round-trips NUL and lone surrogate bodies with identical hashes', async () => {
      const bodies = [said('a\u0000b'), said('x\ud800y'), said('😀')]
      const { events } = await appendBodies({ harness, epoch, bodies })
      const read = await readAll({ harness, visible: false })
      expect(read).toEqual(events)
      const head = await harness.plane.head({ threadId: THREAD })
      expect(head.seq).toBe(3)
    })

    it('keyset paging returns every event exactly once and caps the limit', async () => {
      await seedTo(120)
      const seen = (await readAll({ harness, visible: false, limit: 7 })).map((e) => e.seq)
      expect(seen).toEqual(Array.from({ length: 120 }, (_, i) => i + 1))
      const page = await harness.plane.readEvents({
        threadId: THREAD,
        afterSeq: 0,
        limit: 5000,
        visible: false,
      })
      expect(page.events.length).toBe(120)
      expect(page.next).toBeUndefined()
    })

    it('byte-bounded paging returns every event once and keeps pages within maxBytes', async () => {
      const bodies: RecordEventBody[] = Array.from({ length: 25 }, (_, i) =>
        said(`m${i}${'x'.repeat(300)}`),
      )
      bodies.push(said('oversize-'.repeat(2000)))
      const { events } = await appendBodies({ harness, epoch, bodies })
      const maxBytes = 2_000
      const seen: RecordEvent[] = []
      let afterSeq = 0
      for (let guard = 0; guard < 100; guard += 1) {
        const page = await harness.plane.readEvents({
          threadId: THREAD,
          afterSeq,
          limit: 100,
          visible: false,
          maxBytes,
        })
        expect(page.events.length).toBeGreaterThan(0)
        const bytes = page.events.reduce(
          (sum, event) => sum + Buffer.byteLength(canonicalJson(event), 'utf8'),
          0,
        )
        if (page.events.length > 1) expect(bytes).toBeLessThanOrEqual(maxBytes)
        seen.push(...page.events)
        if (page.next === undefined) break
        afterSeq = page.next
      }
      expect(seen).toEqual(events)
    })

    it('budgets multi-byte text in UTF-8 bytes, not code units', async () => {
      const { events } = await appendBodies({
        harness,
        epoch,
        bodies: [said('漢'.repeat(400)), said('字'.repeat(400))],
      })
      const canonicalBytes = events.map((event) => Buffer.byteLength(canonicalJson(event), 'utf8'))
      const utf16Units = events.map((event) => canonicalJson(event).length)
      for (const [index, event] of events.entries()) {
        expect(canonicalBytes[index]).toBeGreaterThan(utf16Units[index] as number)
        const page = await harness.plane.readEvents({
          threadId: THREAD,
          afterSeq: event.seq - 1,
          limit: 100,
          visible: false,
          maxBytes: (canonicalBytes[index] as number) + 1,
        })
        expect(page.events).toEqual([event])
      }
      const both = await harness.plane.readEvents({
        threadId: THREAD,
        afterSeq: 0,
        limit: 100,
        visible: false,
        maxBytes: (canonicalBytes[0] as number) + (canonicalBytes[1] as number),
      })
      expect(both.events).toEqual(events)
    })

    it('concurrent appends at the same seq accept exactly one', async () => {
      const head = await harness.plane.head({ threadId: THREAD })
      const attempts = Array.from({ length: 6 }, (_, i) =>
        harness.plane.append({
          threadId: THREAD,
          epoch,
          events: mint({ bodies: [said(`w${i}`)], epoch, from: head }),
        }),
      )
      const outcomes = await Promise.all(attempts)
      expect(outcomes.filter((o) => o.ok).length).toBe(1)
      for (const loser of outcomes.filter((o) => !o.ok)) {
        expect(loser).toMatchObject({ refusal: { kind: 'seq-mismatch', expected: 2 } })
      }
      expect((await readAll({ harness, visible: false })).length).toBe(1)
    })
  })
}
