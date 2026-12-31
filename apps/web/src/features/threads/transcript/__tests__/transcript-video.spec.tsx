import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'
import type { Root } from 'react-dom/client'

import { TranscriptVideo, VIDEO_NOT_PLAYABLE } from '../transcript-video'

const FIRST = 'https://blob.example/clip.mp4?sig=1'
const RESIGNED = 'https://blob.example/clip.mp4?sig=2'
const FRESH = 'https://blob.example/clip.mp4?sig=3'

let root: Root | null = null

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterEach(async () => {
  const mounted = root
  root = null
  if (mounted !== null) await act(async () => mounted.unmount())
  document.body.innerHTML = ''
})

afterAll(async () => {
  await unregisterDom()
})

const show = async (args: { url: string; renew?: () => Promise<string | undefined> }) => {
  const { createRoot } = await import('react-dom/client')
  if (root === null) {
    const container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
  }
  const mounted = root
  const renew = args.renew ?? (async () => FRESH)
  await act(async () =>
    mounted.render(<TranscriptVideo url={args.url} path="clip.mp4" label="Clip" renew={renew} />),
  )
}

const player = (): HTMLVideoElement => {
  const video = document.querySelector('video')
  if (video === null) throw new Error('no video')
  return video
}

const fire = (type: string) => act(async () => void player().dispatchEvent(new Event(type)))

describe('TranscriptVideo', () => {
  it('keeps playing the same source when the url is only signed again', async () => {
    await show({ url: FIRST })
    const before = player()
    await show({ url: RESIGNED })

    expect(player()).toBe(before)
    expect(player().getAttribute('src')).toBe(FIRST)
  })

  it('picks up at the same time after an expired url is renewed', async () => {
    await show({ url: FIRST })
    await fire('loadedmetadata')
    player().currentTime = 12
    await fire('error')
    expect(player().getAttribute('src')).toBe(FRESH)

    player().currentTime = 0
    await fire('loadedmetadata')
    expect(player().currentTime).toBe(12)
  })

  it('names the file, and asks once, when a fresh url does not play either', async () => {
    let renewals = 0
    await show({
      url: FIRST,
      renew: async () => {
        renewals += 1
        return FRESH
      },
    })
    await fire('error')
    await fire('error')

    expect(renewals).toBe(1)
    expect(document.querySelector('video')).toBeNull()
    expect(document.body.textContent).toContain(VIDEO_NOT_PLAYABLE)
    expect(document.body.textContent).toContain('clip.mp4')
  })

  it('names the file when the renewal itself fails', async () => {
    await show({
      url: FIRST,
      renew: async () => {
        throw new Error('offline')
      },
    })
    await fire('error')

    expect(document.body.textContent).toContain(VIDEO_NOT_PLAYABLE)
  })
})
