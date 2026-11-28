import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { act, useSyncExternalStore } from 'react'

import {
  createSessionFollower,
  ESessionConnection,
  EStreamConnectionState,
  memorySessionLog,
  type SessionFollower,
} from '@dltech/atlas-client/stream'
import {
  createFakeScheduler,
  eventsMessage,
  headOf,
  mintUserEvents,
} from '@dltech/atlas-client/stream-fixture'

import { ThreadComposer } from '@/features/threads/thread-composer'
import { ETurnKind } from '@/features/threads/data/transcript-turns'
import { useSessionComposer } from '../use-session-composer'
import { useStagedMessages } from '../use-staged-messages'
import { useQueuedTranscript } from '../use-queued-transcript'

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => unregisterDom())

function Probe({ follower, working }: { follower: SessionFollower; working: boolean }) {
  const snapshot = useSyncExternalStore(follower.subscribe, follower.getSnapshot)
  const composer = useSessionComposer({
    sessionId: `catch-up-send-${working}`,
    working,
    api: { post: async () => ({ inboxId: 1 }) },
  })
  const staged = useStagedMessages({
    sessionId: `catch-up-send-${working}`,
    events: snapshot.events,
    pending: snapshot.pending,
    draft: composer.draft,
    onDraftChange: composer.setDraft,
    onRestoreAttachments: () => undefined,
  })
  const transcript = useQueuedTranscript({
    sessionId: `catch-up-send-${working}`,
    events: snapshot.events,
    foldable: snapshot.foldable,
    pending: snapshot.pending,
    staged: staged.staged,
    items: [],
    draft: composer.draft,
    onDraftChange: composer.setDraft,
    onRestoreAttachments: () => undefined,
  })
  return (
    <>
      <ThreadComposer
        value="send while catching up"
        onValueChange={composer.setDraft}
        sending={composer.sending}
        onSubmit={() =>
          void composer.handleSubmit({
            text: 'send while catching up',
            stage: staged.stage,
            onSent: () => undefined,
          })
        }
      />
      <div data-slot="sent-message">
        {transcript.transcript.map((row) => (
          <p key={row.id}>{'text' in row ? row.text : ''}</p>
        ))}
        {transcript.queued.rows.map((row) => (
          <p key={row.id}>{row.turn.kind === ETurnKind.User ? row.turn.item.text : ''}</p>
        ))}
      </div>
    </>
  )
}

describe('sending during held catch-up on web', () => {
  for (const working of [false, true]) {
    it(`shows an accepted ${working ? 'queued' : 'idle'} send before the live page`, async () => {
      const follower = createSessionFollower({
        sessionId: `catch-up-send-${working}`,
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
      expect(follower.getSnapshot().connection).toBe(ESessionConnection.CatchingUp)
      expect(follower.getSnapshot().events).toEqual(cached)
      const { createRoot } = await import('react-dom/client')
      const host = document.createElement('div')
      const root = createRoot(host)
      try {
        await act(async () => root.render(<Probe follower={follower} working={working} />))
        expect(host.querySelector('textarea')?.readOnly).toBe(false)
        expect(host.querySelector('button[aria-label="Send"]')?.hasAttribute('disabled')).toBe(
          false,
        )
        await act(async () =>
          host
            .querySelector('form')
            ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })),
        )
        expect(host.querySelector('[data-slot="sent-message"]')?.textContent).toContain(
          'send while catching up',
        )
        expect(follower.getSnapshot().connection).toBe(ESessionConnection.CatchingUp)
        expect(follower.getSnapshot().events).toEqual(cached)
      } finally {
        await act(async () => root.unmount())
      }
    })
  }
})
