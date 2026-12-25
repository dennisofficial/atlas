import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

import type { ChatHandle } from '@dltech/atlas-ui/ai/chat'
import { MessageImageThumb } from '@dltech/atlas-ui/ai/message-images'
import { EToolKind, EToolState } from '@dltech/atlas-ui/ai/tool'
import { EWorkAction } from '@dltech/atlas-client/transcript'

import { ETranscriptKind, type TranscriptItem } from '../../data/transcript-items'
import { turnsOf, type Turn } from '../../data/transcript-turns'
import type { TranscriptActions } from '../transcript-turn'

mock.module('../../data/gallery-source', () => ({
  gallerySourceUrlOf: async () => 'https://media.test/resolved.png',
}))

mock.module('../../data/media-urls', () => ({
  mediaUrls: { urlOf: async () => 'https://media.test/read.png' },
}))

const turnFold = await import('../../data/turn-fold')
const turnFolds = mock(turnFold.turnFoldsOf)

mock.module('../../data/turn-fold', () => ({ ...turnFold, turnFoldsOf: turnFolds }))

const { GalleryTurn, TranscriptGallery } = await import('../transcript-gallery')
const { TurnView } = await import('../transcript-turn')
const { ToolPictureSessionProvider } = await import('../tool-picture-session')

const pictureOf = (seed: string) =>
  ({
    kind: 'media',
    media: { hash: seed.repeat(64), mediaType: 'image/png', size: 4, width: 8, height: 6 },
  }) as const

const readOf = (id: string, seed: string): TranscriptItem => ({
  kind: ETranscriptKind.Tools,
  id,
  calls: [
    {
      id: `${id}-call`,
      kind: EToolKind.Read,
      state: EToolState.Done,
      label: 'read',
      work: {
        action: EWorkAction.Read,
        path: null,
        running: false,
        failed: false,
        live: 'Reading a file',
      },
      image: { id: `${id}#image`, picture: pictureOf(seed), alt: `${id}.png` },
    },
  ],
})

const shown = (name: string): TranscriptItem => ({
  kind: ETranscriptKind.Agent,
  id: name,
  text: `![${name}](${name}.png)`,
  streaming: false,
})

const items: TranscriptItem[] = [
  { kind: ETranscriptKind.User, id: 'u1', text: 'look' },
  shown('one'),
  shown('two'),
  shown('three'),
]

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await unregisterDom()
})

const counter = () => document.body.querySelector('[data-carousel-counter]')?.textContent ?? null

const ACTIONS: TranscriptActions = {
  rewind: null,
  summarise: null,
  resume: null,
  openChanges: null,
  openAgent: null,
  openPodSize: null,
  podStart: {},
  retryWake: null,
}

describe('the transcript gallery', () => {
  it('indexes the gallery only while it is open', async () => {
    turnFolds.mockClear()
    const centerWithinItem = mock((_args: { itemId: string; selector: string }) => true)
    const chatRef = { current: { centerWithinItem } satisfies ChatHandle }
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const render = async (turns: readonly Turn[]) =>
      act(async () =>
        root.render(
          <TranscriptGallery sessionId="ses_1" turns={turns} chatRef={chatRef}>
            <GalleryTurn turnId="turn:u1">
              <MessageImageThumb
                image={{ id: 'two.png', src: 'https://media.test/two.png', alt: 'two.png' }}
              />
            </GalleryTurn>
          </TranscriptGallery>,
        ),
      )
    await render(turnsOf({ items, working: false }))
    expect(turnFolds.mock.calls.length).toBe(0)

    const trigger = host.querySelector<HTMLElement>('[data-gallery-image="two.png"]')
    if (trigger === null) throw new Error('no gallery thumb')
    await act(async () => trigger.click())
    expect(turnFolds.mock.calls.length).toBeGreaterThan(0)
    expect(counter()).toBe('2 / 3')

    const indexedOnOpen = turnFolds.mock.calls.length
    const grown = [...items, shown('four')]
    await render(turnsOf({ items: grown, working: false }))
    expect(turnFolds.mock.calls.length).toBeGreaterThan(indexedOnOpen)
    expect(counter()).toBe('2 / 4')

    const close = document.body.querySelector<HTMLElement>('[data-slot="dialog-close"]')
    await act(async () => close?.click())
    const indexedOnceClosed = turnFolds.mock.calls.length
    await render(turnsOf({ items: [...grown, shown('five')], working: false }))
    expect(turnFolds.mock.calls.length).toBe(indexedOnceClosed)
    await act(async () => root.unmount())
    host.remove()
  })

  it('opens at the clicked image, pages through the thread and centres the last one on close', async () => {
    const centerWithinItem = mock((_args: { itemId: string; selector: string }) => true)
    const chatRef = { current: { centerWithinItem } satisfies ChatHandle }
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () =>
      root.render(
        <TranscriptGallery
          sessionId="ses_1"
          turns={turnsOf({ items, working: false })}
          chatRef={chatRef}
        >
          <GalleryTurn turnId="turn:u1">
            <MessageImageThumb
              image={{ id: 'two.png', src: 'https://media.test/two.png', alt: 'two.png' }}
            />
          </GalleryTurn>
        </TranscriptGallery>,
      ),
    )

    const trigger = host.querySelector<HTMLElement>('[data-gallery-image="two.png"]')
    if (trigger === null) throw new Error('no gallery thumb')
    await act(async () => trigger.click())
    expect(counter()).toBe('2 / 3')
    expect(document.body.querySelector('[data-image-zoom-stage] img')?.getAttribute('src')).toBe(
      'https://media.test/two.png',
    )

    const next = document.body.querySelector<HTMLElement>('[aria-label="Next image"]')
    await act(async () => next?.click())
    expect(counter()).toBe('3 / 3')

    const close = document.body.querySelector<HTMLElement>('[data-slot="dialog-close"]')
    await act(async () => close?.click())

    expect(centerWithinItem).toHaveBeenCalledTimes(1)
    expect(centerWithinItem.mock.calls[0]?.[0]).toEqual({
      itemId: 'turn:u1',
      selector: '[data-gallery-image="three\\.png"]',
    })
    await act(async () => root.unmount())
    host.remove()
  })

  it('opens the fold of an ended turn when the last image viewed sits inside it', async () => {
    const centerWithinItem = mock((_args: { itemId: string; selector: string }) => true)
    const chatRef = { current: { centerWithinItem } satisfies ChatHandle }
    const ended: TranscriptItem[] = [
      { kind: ETranscriptKind.User, id: 'u1', text: 'go', at: '2026-12-07T10:00:00.000Z' },
      {
        kind: ETranscriptKind.Agent,
        id: 'a0',
        text: 'drafted ![draft](draft.png)',
        streaming: false,
        at: '2026-12-07T10:00:01.000Z',
      },
      { ...readOf('shot', 'a'), at: '2026-12-07T10:00:02.000Z' },
      {
        kind: ETranscriptKind.Agent,
        id: 'a1',
        text: 'done ![one](one.png)',
        streaming: false,
        at: '2026-12-07T10:00:03.000Z',
      },
    ]
    const turns = turnsOf({ items: ended, working: false })
    const agentTurn = turns[1]
    if (agentTurn === undefined) throw new Error('no agent turn')
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () =>
      root.render(
        <ToolPictureSessionProvider value="ses_1">
          <TranscriptGallery sessionId="ses_1" turns={turns} chatRef={chatRef}>
            <GalleryTurn turnId={agentTurn.id}>
              <TurnView turn={agentTurn} now={0} userName={undefined} actions={ACTIONS} />
              <MessageImageThumb
                image={{ id: 'one.png', src: 'https://media.test/one.png', alt: 'one' }}
              />
            </GalleryTurn>
          </TranscriptGallery>
        </ToolPictureSessionProvider>,
      ),
    )
    expect(host.textContent).not.toContain('drafted')

    const trigger = host.querySelector<HTMLElement>('[data-gallery-image="one.png"]')
    if (trigger === null) throw new Error('no gallery thumb')
    await act(async () => trigger.click())
    expect(counter()).toBe('2 / 2')

    const previous = document.body.querySelector<HTMLElement>('[aria-label="Previous image"]')
    await act(async () => previous?.click())
    expect(counter()).toBe('1 / 2')

    const close = document.body.querySelector<HTMLElement>('[data-slot="dialog-close"]')
    await act(async () => close?.click())

    expect(host.textContent).toContain('drafted')
    expect(centerWithinItem.mock.calls[0]?.[0]).toEqual({
      itemId: agentTurn.id,
      selector: '[data-gallery-image="draft\\.png"]',
    })
    await act(async () => root.unmount())
    host.remove()
  })
})
