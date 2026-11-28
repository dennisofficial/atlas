import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'

import {
  createSessionFollower,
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

import { EBootStepState } from '@dltech/atlas-wire/web'

import { ETranscriptKind, type TranscriptRow } from '../data/transcript-items'
import { mountLive } from './transcript-mount'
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

const rowsOf = (follower: SessionFollower): TranscriptRow[] =>
  follower
    .getSnapshot()
    .events.flatMap((event) =>
      event.type === 'user-said'
        ? [{ kind: ETranscriptKind.User, id: event.id, text: event.text ?? '', at: event.at }]
        : [],
    )

const setup = async () => {
  const follower = createSessionFollower({
    sessionId: 'scroll-catch-up',
    log: memorySessionLog(),
    scheduler: createFakeScheduler().scheduler,
    onResnap: () => undefined,
  })
  await follower.hydrated
  follower.setConnection(EStreamConnectionState.Open)
  const cached = mintUserEvents({ count: 20 })
  follower.handleMessage(eventsMessage({ id: 's1', events: cached, live: true }))
  const onLoadOlder = async () => 0
  const boot = { state: EBootStepState.Done, steps: [] }
  const view = await mountLive({ rewind: null, rows: rowsOf(follower), onLoadOlder, boot })
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 200))
  })
  follower.markResubscribing()
  const arriving = mintUserEvents({ count: 4, from: headOf(cached) })
  follower.handleMessage(eventsMessage({ id: 's1', events: arriving.slice(0, 3), live: false }))
  expect(follower.getSnapshot().events).toHaveLength(20)
  const viewport = document.body.querySelector<HTMLElement>('[data-slot="chat-viewport"]')
  if (viewport === null) throw new Error('no transcript viewport')
  return {
    viewport,
    land: async () => {
      follower.handleMessage(eventsMessage({ id: 's1', events: arriving.slice(3), live: true }))
      await view.render({ rewind: null, rows: rowsOf(follower), onLoadOlder, boot })
    },
    done: view.done,
  }
}

describe('held catch-up scroll', () => {
  it('keeps the reader on the same content when new user turns land', async () => {
    const view = await setup()
    try {
      await act(async () => {
        view.viewport.dispatchEvent(new WheelEvent('wheel', { deltaY: -500, bubbles: true }))
      })
      expect(document.body.querySelector('button[data-active="true"]')).not.toBeNull()
      await act(async () => {
        view.viewport.scrollTop = 160
        view.viewport.dispatchEvent(new Event('scroll'))
      })
      const before = view.viewport.scrollTop
      expect(before).toBe(160)
      await view.land()
      expect(view.viewport.scrollTop).toBe(before)
      expect(document.body.querySelector('button[data-active="true"]')).not.toBeNull()
    } finally {
      await view.done()
    }
  })

  it('keeps following the bottom when the reader was already there', async () => {
    const view = await setup()
    try {
      const before = view.viewport.scrollTop
      await view.land()
      expect(view.viewport.scrollTop).toBeGreaterThan(before)
      expect(document.body.querySelector('button[data-active="true"]')).toBeNull()
    } finally {
      await view.done()
    }
  })
})
