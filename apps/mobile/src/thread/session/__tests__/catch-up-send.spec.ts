import { describe, expect, it } from 'bun:test'

import {
  createSessionFollower,
  ESessionConnection,
  EStreamConnectionState,
  memorySessionLog,
} from '@dltech/atlas-client/stream'
import { composerSendStateOf } from '@dltech/atlas-client/session'
import {
  createFakeScheduler,
  eventsMessage,
  headOf,
  mintUserEvents,
} from '@dltech/atlas-client/stream-fixture'
import { ESessionStatus } from '@dltech/atlas-core'

import { ERowKind } from '../../rows'
import { queuedTranscriptOf } from '../queued-transcript'
import { stagedRowsOf } from '../rows'
import { postStagedSend, type StagedSend } from '../staged-send'

describe('sending during held catch-up on mobile', () => {
  for (const working of [false, true]) {
    it(`shows an accepted ${working ? 'queued' : 'idle'} send before the live page`, async () => {
      const follower = createSessionFollower({
        sessionId: 'catch-up-send',
        log: memorySessionLog(),
        scheduler: createFakeScheduler().scheduler,
        onResnap: () => undefined,
      })
      await follower.hydrated
      follower.setConnection(EStreamConnectionState.Open)
      const cached = mintUserEvents({ count: 1 })
      follower.handleMessage(eventsMessage({ id: 's1', events: cached, live: true }))
      follower.markResubscribing()
      const pages = mintUserEvents({ count: 2, from: headOf(cached) })
      follower.handleMessage(eventsMessage({ id: 's1', events: pages.slice(0, 1), live: false }))
      const snapshot = {
        ...follower.getSnapshot(),
        status: working
          ? { state: ESessionStatus.Thinking, lease: { epoch: 1, holderHostId: 1, live: true } }
          : undefined,
      }
      expect(snapshot.connection).toBe(ESessionConnection.CatchingUp)
      expect(snapshot.events).toEqual(cached)
      expect(snapshot.cursor).toBeDefined()
      const staged: StagedSend[] = []
      const posted: string[] = []
      await postStagedSend({
        sessionId: 'catch-up-send',
        message: { clientId: 'mine', text: 'send while catching up', attachments: [] },
        post: async (input) => {
          posted.push(input.text ?? '')
          return { inboxId: 1 }
        },
        onPosted: (message) => staged.push(message),
      })
      const rows = stagedRowsOf({ snapshot, staged, now: 0 })
      const queued = queuedTranscriptOf({ snapshot, staged, now: 0 })
      const visible = [...rows, ...queued.rows.map((entry) => entry.row)]
      expect(posted).toEqual(['send while catching up'])
      expect(visible).toHaveLength(1)
      expect(visible[0]?.kind === ERowKind.Message ? visible[0].text : '').toBe(
        'send while catching up',
      )
      expect(follower.getSnapshot().connection).toBe(ESessionConnection.CatchingUp)
      expect(follower.getSnapshot().events).toEqual(cached)
      expect(
        composerSendStateOf({ text: 'next message', attached: false, working, sending: false })
          .canSend,
      ).toBe(true)
    })
  }

  it('does not stage a failed post', async () => {
    const staged: StagedSend[] = []
    await expect(
      postStagedSend({
        sessionId: 'catch-up-send',
        message: { clientId: 'mine', text: 'retry this', attachments: [] },
        post: async () => {
          throw new Error('offline')
        },
        onPosted: (message) => staged.push(message),
      }),
    ).rejects.toThrow('offline')
    expect(staged).toEqual([])
  })
})
