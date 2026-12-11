import { beforeEach, describe, expect, it } from 'bun:test'
import {
  EInputConsumed,
  EMessageOrigin,
  EStopCause,
  INBOX_KIND_STOP,
  stopCauseOf,
} from '@dltech/atlas-core'

import { ControlPlane } from '../../control-plane'
import type { ConformanceParams } from './conformance'
import { createSessionParams, HOLDER_HOST, mint, SESSION, T0 } from './support'

const after = (params: { iso: string; offsetMs: number }): string =>
  new Date(Date.parse(params.iso) + params.offsetMs).toISOString()

export function describeControlPlaneSessionArchiveStop(params: ConformanceParams): void {
  describe(`ControlPlane archived session stops (${params.name})`, () => {
    let plane: ControlPlane
    let setNow: (iso: string) => void

    beforeEach(async () => {
      await params.reset()
      let now = T0
      setNow = (iso) => (now = iso)
      plane = new ControlPlane({ store: params.makeStore(), clock: () => now })
    })

    const seedSession = async (args: { offsetMs: number }): Promise<void> => {
      setNow(after({ iso: T0, offsetMs: args.offsetMs }))
      const threadId = `t-${SESSION}`
      await plane.createSession(createSessionParams({ sessionId: SESSION, mainThreadId: threadId }))
      const { epoch } = await plane.grant({ sessionId: SESSION, hostId: HOLDER_HOST })
      const head = await plane.head({ threadId })
      const outcome = await plane.append({
        threadId,
        epoch,
        events: mint({
          bodies: [{ type: 'workspace-prepared' }],
          epoch,
          from: head,
          threadId,
        }),
      })
      if (!outcome.ok) throw new Error(JSON.stringify(outcome.refusal))
      await plane.revoke({ sessionId: SESSION, wantsHolder: false })
    }

    const archiveStopsOf = async () =>
      (await plane.readInbox({ sessionId: SESSION, afterId: 0, limit: 50 })).filter(
        (entry) => entry.kind === INBOX_KIND_STOP && stopCauseOf(entry) === EStopCause.Archive,
      )

    const archive = async (offsetMs: number): Promise<void> => {
      await plane.setSessionArchived({
        sessionId: SESSION,
        archivedAt: after({ iso: T0, offsetMs }),
      })
    }

    const claimedOf = async (): Promise<string[]> => {
      const hostId = await params.nextHostId()
      await params.holdPresence(hostId)
      return (await plane.claimNext({ hostId, limit: 5 })).leases.map((lease) => lease.sessionId)
    }

    it('posts one archive stop to a held session and leaves its epoch in place', async () => {
      await seedSession({ offsetMs: 0 })
      const held = await plane.grant({ sessionId: SESSION, hostId: HOLDER_HOST })

      await archive(5000)

      const current = await plane.currentLease({ sessionId: SESSION })
      expect(current.lease.epoch).toBe(held.epoch)
      expect(current.lease.holderHostId).toBe(HOLDER_HOST)
      expect(await archiveStopsOf()).toHaveLength(1)
    })

    it('posts the archive stop only once across a repeat archive', async () => {
      await seedSession({ offsetMs: 0 })
      await plane.grant({ sessionId: SESSION, hostId: HOLDER_HOST })
      await archive(5000)
      await archive(9000)
      expect(await archiveStopsOf()).toHaveLength(1)
    })

    it('posts an archive stop to a held descendant the cascade archives', async () => {
      await seedSession({ offsetMs: 0 })
      await plane.spawnPeer({
        spawnerSessionId: SESSION,
        sessionId: 'peer-1',
        mainThreadId: 't-peer-1',
        title: 'Peer session',
      })
      await plane.grant({ sessionId: 'peer-1', hostId: HOLDER_HOST })

      await archive(5000)

      const peerStops = (
        await plane.readInbox({ sessionId: 'peer-1', afterId: 0, limit: 50 })
      ).filter(
        (entry) => entry.kind === INBOX_KIND_STOP && stopCauseOf(entry) === EStopCause.Archive,
      )
      expect(peerStops).toHaveLength(1)
      expect(await archiveStopsOf()).toHaveLength(0)
    })

    it('admits an archived session that holds an unconsumed archive stop', async () => {
      await seedSession({ offsetMs: 0 })
      await plane.grant({ sessionId: SESSION, hostId: HOLDER_HOST })
      await archive(5000)

      expect(await claimedOf()).toContain(SESSION)
    })

    it('skips an archived session whose only unconsumed entries are messages', async () => {
      await seedSession({ offsetMs: 0 })
      await archive(5000)
      await plane.post({
        sessionId: SESSION,
        kind: 'message',
        payload: JSON.stringify({ text: 'hi', via: EMessageOrigin.Operator }),
      })

      expect(await claimedOf()).not.toContain(SESSION)
    })

    it('skips an archived session whose only archive is an operator stop', async () => {
      await seedSession({ offsetMs: 0 })
      await plane.post({ sessionId: SESSION, kind: INBOX_KIND_STOP, payload: '{}' })
      await archive(5000)

      expect(await claimedOf()).not.toContain(SESSION)
    })

    it('does not throw on an archived session holding a stop whose payload is malformed JSON', async () => {
      await seedSession({ offsetMs: 0 })
      await plane.post({ sessionId: SESSION, kind: INBOX_KIND_STOP, payload: '{not json' })
      await archive(5000)

      expect(await claimedOf()).not.toContain(SESSION)
    })

    it('does not throw on an archived session holding a stop whose JSON holds a NUL escape', async () => {
      await seedSession({ offsetMs: 0 })
      await plane.post({
        sessionId: SESSION,
        kind: INBOX_KIND_STOP,
        payload: '{"cause":"archive","x":"\\u0000"}',
      })
      await archive(5000)

      expect(await claimedOf()).not.toContain(SESSION)
    })

    it('skips an archived session with an operator stop and a message', async () => {
      await seedSession({ offsetMs: 0 })
      await plane.post({ sessionId: SESSION, kind: INBOX_KIND_STOP, payload: '{}' })
      await plane.post({
        sessionId: SESSION,
        kind: 'message',
        payload: JSON.stringify({ text: 'hi', via: EMessageOrigin.Operator }),
      })
      await archive(5000)

      expect(await claimedOf()).not.toContain(SESSION)
    })

    it('stops admitting an archived session once its stop is consumed', async () => {
      await seedSession({ offsetMs: 0 })
      const held = await plane.grant({ sessionId: SESSION, hostId: HOLDER_HOST })
      await archive(5000)
      const [stop] = await archiveStopsOf()
      if (stop === undefined) throw new Error('no archive stop was posted')
      const head = await plane.head({ threadId: `t-${SESSION}` })
      const consumed = await plane.append({
        threadId: `t-${SESSION}`,
        epoch: held.epoch,
        events: mint({
          bodies: [
            { type: 'input-consumed', inboxId: stop.inboxId, consumed: EInputConsumed.Stop },
          ],
          epoch: held.epoch,
          from: head,
          threadId: `t-${SESSION}`,
        }),
      })
      expect(consumed.ok).toBe(true)

      expect(await claimedOf()).not.toContain(SESSION)
    })
  })
}
