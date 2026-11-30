import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'

import type { RecordEvent } from '@dltech/atlas-core'
import { headOf, mintUserEvents } from '@dltech/atlas-client/stream-fixture'

import { ThreadComposer } from '../thread-composer'
import { ETranscriptKind, type TranscriptRow } from '../data/transcript-items'
import { sessionsApi } from '@/features/sessions/data/sessions-api'
import { useSessionComposer } from '@/features/sessions/data/use-session-composer'
import { useStagedMessages } from '@/features/sessions/data/use-staged-messages'
import { useQueuedTranscript } from '@/features/sessions/data/use-queued-transcript'
import { treeOf } from './transcript-mount'
import { installVirtuaViewport } from './virtua-viewport'

let restoreViewport = () => {}
const previousFetch = globalThis.fetch
beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  globalThis.fetch = Object.assign(async () => new Response(null, { status: 503 }), {
    preconnect: () => undefined,
  })
  restoreViewport = installVirtuaViewport()
})
afterAll(async () => {
  restoreViewport()
  globalThis.fetch = previousFetch
  await unregisterDom()
})

const pending = { pending: [] }
const onLoadOlder = async () => 0
const rowsOf = (events: readonly RecordEvent[]): TranscriptRow[] =>
  events.flatMap((event) =>
    event.type === 'user-said'
      ? [
          {
            kind: ETranscriptKind.User,
            id: event.id,
            text: event.text ?? '',
            at: event.at,
            ...(event.clientId === undefined ? {} : { clientId: event.clientId }),
          },
        ]
      : [],
  )

type ProbeProps = {
  sessionId: string
  working: boolean
  events: RecordEvent[]
  api: Pick<typeof sessionsApi, 'post'>
}

function Probe({ sessionId, working, events, api }: ProbeProps) {
  const composer = useSessionComposer({ sessionId, working, api })
  const staged = useStagedMessages({
    sessionId,
    events,
    pending,
    draft: composer.draft,
    onDraftChange: composer.setDraft,
    onRestoreAttachments: () => undefined,
  })
  const transcript = useQueuedTranscript({
    sessionId,
    events,
    foldable: events,
    pending,
    staged: staged.staged,
    items: rowsOf(events),
    draft: composer.draft,
    onDraftChange: composer.setDraft,
    onRestoreAttachments: () => undefined,
  })
  return (
    <>
      <ThreadComposer
        value="my new message"
        onValueChange={composer.setDraft}
        sending={false}
        onSubmit={() =>
          void composer.handleSubmit({
            text: 'my new message',
            stage: staged.stage,
            onSent: () => undefined,
          })
        }
      />
      {treeOf({
        rewind: null,
        rows: transcript.transcript,
        queued: transcript.queued,
        working,
        onLoadOlder,
        lastSentClientId: composer.lastSentClientId,
      })}
    </>
  )
}

const setup = async ({
  working,
  waitForPost = false,
}: {
  working: boolean
  waitForPost?: boolean
}) => {
  const sessionId = crypto.randomUUID()
  const { createRoot } = await import('react-dom/client')
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  let events = mintUserEvents({ count: 20 })
  let sentClientId: string | undefined
  let resolvePost = () => {}
  const posted = new Promise<void>((resolve) => {
    resolvePost = resolve
  })
  const api: ProbeProps['api'] = {
    post: async (input) => {
      sentClientId = input.clientId
      if (waitForPost) await posted
      return { inboxId: 1 }
    },
  }
  const render = async () =>
    act(async () =>
      root.render(<Probe sessionId={sessionId} working={working} events={events} api={api} />),
    )
  await render()
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 200))
  })
  const viewport = host.querySelector<HTMLElement>('[data-slot="chat-viewport"]')
  if (viewport === null) throw new Error('no transcript viewport')
  const detach = async () => {
    await act(async () =>
      viewport.dispatchEvent(new WheelEvent('wheel', { deltaY: -500, bubbles: true })),
    )
    await act(async () => {
      viewport.scrollTop = 160
      viewport.dispatchEvent(new Event('scroll'))
    })
    expect(viewport.scrollTop).toBe(160)
    expect(host.querySelector('button[data-active="true"]')).not.toBeNull()
  }
  await detach()
  return {
    host,
    viewport,
    detach,
    send: async () => {
      await act(async () =>
        host
          .querySelector('form')
          ?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })),
      )
      await act(async () => viewport.dispatchEvent(new Event('scroll')))
    },
    land: async () => {
      const arriving = mintUserEvents({ count: 1, from: headOf(events) })
      events = [
        ...events,
        ...arriving.map((event) =>
          event.type === 'user-said'
            ? { ...event, clientId: sentClientId, text: 'my new message' }
            : event,
        ),
      ]
      await render()
    },
    finishPost: async () => {
      await act(async () => {
        resolvePost()
      })
      await act(async () => viewport.dispatchEvent(new Event('scroll')))
    },
    done: async () => {
      await act(async () => root.unmount())
      host.remove()
    },
  }
}

describe('local sends from a detached transcript', () => {
  for (const working of [false, true]) {
    it(`reattaches once for an accepted ${working ? 'queued' : 'idle'} send`, async () => {
      const view = await setup({ working })
      try {
        await view.send()
        expect(view.viewport.scrollTop).toBeGreaterThan(160)
        expect(view.host.querySelector('button[data-active="true"]')).toBeNull()
        expect(view.host.querySelector('[data-slot="chat"]')?.textContent).toContain(
          'my new message',
        )
        if (working) expect(view.host.querySelector('[data-queued="user"]')).not.toBeNull()
        await view.detach()
        await view.land()
        expect(view.viewport.scrollTop).toBe(160)
        expect(view.host.querySelector('button[data-active="true"]')).not.toBeNull()
      } finally {
        await view.done()
      }
    })
  }

  it('reattaches at send and keeps one row when the durable message arrives before POST resolves', async () => {
    const view = await setup({ working: false, waitForPost: true })
    try {
      await view.send()
      expect(view.viewport.scrollTop).toBeGreaterThan(160)
      await view.land()
      await view.finishPost()
      expect(view.viewport.scrollTop).toBeGreaterThan(160)
      expect(view.host.querySelector('button[data-active="true"]')).toBeNull()
      expect(
        view.host.querySelector('[data-slot="chat"]')?.textContent?.match(/my new message/g),
      ).toHaveLength(1)
    } finally {
      await view.done()
    }
  })
})
