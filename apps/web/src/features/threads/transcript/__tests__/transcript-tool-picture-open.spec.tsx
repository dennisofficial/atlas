import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

import { toCallId } from '@dltech/atlas-core'
import { ECallState } from '@dltech/atlas-client/transcript'

mock.module('../../data/media-urls', () => ({
  mediaUrls: { urlOf: async () => 'https://media.test/shot.png' },
}))

const { TranscriptToolPicture } = await import('../transcript-tool-picture')
const { ToolPictureSessionProvider } = await import('../tool-picture-session')
const { ToolRow } = await import('../transcript-tool-row')
const { toolCallItemOf } = await import('../../data/transcript-tools')

const HASH = 'a'.repeat(64)

const pictureOf = () =>
  ({
    kind: 'media',
    media: { hash: HASH, mediaType: 'image/png', size: 4, width: 8, height: 6 },
  }) as const

const viewOf = (picture: ReturnType<typeof pictureOf>) => (
  <ToolPictureSessionProvider value="ses_1">
    <TranscriptToolPicture id="call-1#image" alt="shot.png" picture={picture} />
  </ToolPictureSessionProvider>
)

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await unregisterDom()
})

describe('an opened transcript picture', () => {
  it('stays open when a live update rebuilds the same picture', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () => root.render(viewOf(pictureOf())))

    const trigger = host.querySelector('button[aria-label="Open shot.png"]')
    if (!(trigger instanceof HTMLElement)) throw new Error('no picture trigger')
    await act(async () => trigger.click())
    expect(document.body.querySelector('[role="dialog"]')).not.toBeNull()

    await act(async () => root.render(viewOf(pictureOf())))

    expect(document.body.querySelector('[role="dialog"]')).not.toBeNull()
    await act(async () => root.unmount())
    host.remove()
  })
})

describe('the tool row of an image read', () => {
  it('shows the picture only once the row is opened', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const call = toolCallItemOf({
      callId: toCallId('c1'),
      name: 'read',
      input: { path: '/work/shot.png' },
      output: { path: '/work/shot.png', mediaType: 'image/png', width: 8, height: 6 },
      modelText: '',
      image: pictureOf(),
      state: ECallState.Ok,
      note: null,
      at: null,
      settledAt: null,
      attachments: [],
    })
    await act(async () =>
      root.render(
        <ToolPictureSessionProvider value="ses_1">
          <ToolRow call={call} onOpenChanges={null} />
        </ToolPictureSessionProvider>,
      ),
    )
    const picture = () => host.querySelector('button[aria-label="Open shot.png"]')
    expect(picture()).toBeNull()

    const trigger = host.querySelector('[data-part="trigger"]')
    if (!(trigger instanceof HTMLElement)) throw new Error('the row does not open')
    await act(async () => trigger.click())
    expect(picture()).not.toBeNull()

    await act(async () => trigger.click())
    expect(picture()).toBeNull()
    await act(async () => root.unmount())
    host.remove()
  })
})
