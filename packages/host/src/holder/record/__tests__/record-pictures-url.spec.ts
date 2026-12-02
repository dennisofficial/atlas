import { describe, expect, it } from 'bun:test'

import type { MediaRef, RecordEventBody } from '@dltech/atlas-core'

import type { HostTimers } from '../../ports'
import { storePictures, type PictureStore } from '../record-pictures'

const AT = '2026-12-01T12:00:00.000Z'

const timers: HostTimers = {
  now: () => Date.parse(AT),
  setTimeout: () => 0,
  clearTimeout: () => {},
  random: () => 0.5,
}

const expiringTimers: HostTimers = {
  ...timers,
  setTimeout: (handler: () => void) => {
    handler()
    return 0
  },
}

const MEDIA: MediaRef = {
  hash: 'd'.repeat(64),
  mediaType: 'image/png',
  size: 70,
  width: 1,
  height: 1,
}

const bodyWith = (url: string) =>
  ({
    type: 'tool-result',
    callId: 'call-1',
    name: 'screenshot',
    modelParts: [
      { type: 'image', bytes: { kind: 'url', url }, mediaType: 'image/png', source: 'shot' },
    ],
  }) as never

const partOf = (body: RecordEventBody) =>
  body.type === 'tool-result' ? body.modelParts : undefined

describe('storePictures url images', () => {
  it('turns a provider image url into a durable media part', async () => {
    const asked: string[] = []
    const pictures: PictureStore = {
      store: async () => null,
      storeUrl: async ({ url }) => {
        asked.push(url)
        return MEDIA
      },
    }

    const body = await storePictures({
      body: bodyWith('https://provider.test/tmp/shot.png'),
      pictures,
      timers,
    })

    expect(asked).toEqual(['https://provider.test/tmp/shot.png'])
    expect(partOf(body)).toEqual([{ type: 'media', media: MEDIA, source: 'shot' }])
  })

  it('keeps no provider url when no store can fetch one', async () => {
    const pictures: PictureStore = { store: async () => null }
    const body = await storePictures({
      body: bodyWith('https://provider.test/tmp/shot.png'),
      pictures,
      timers,
    })

    expect(partOf(body)).toEqual([
      { type: 'text', text: '[picture not kept: no picture store: shot]' },
    ])
    expect(JSON.stringify(body)).not.toContain('provider.test')
  })

  it('keeps no provider url when the fetch is refused', async () => {
    const pictures: PictureStore = {
      store: async () => null,
      storeUrl: async () => null,
    }
    const body = await storePictures({
      body: bodyWith('https://provider.test/tmp/shot.png'),
      pictures,
      timers,
    })

    expect(partOf(body)).toEqual([
      { type: 'text', text: '[picture not kept: refused by the store: shot]' },
    ])
  })

  it('keeps no provider url when the fetch fails', async () => {
    const pictures: PictureStore = {
      store: async () => null,
      storeUrl: async () => {
        throw new Error('blob is down')
      },
    }
    const body = await storePictures({
      body: bodyWith('https://provider.test/tmp/shot.png'),
      pictures,
      timers,
    })

    expect(partOf(body)).toEqual([
      { type: 'text', text: '[picture not kept: the store failed: shot]' },
    ])
  })

  it('keeps no provider url when the fetch outlasts its deadline and aborts it', async () => {
    const signals: AbortSignal[] = []
    const pictures: PictureStore = {
      store: async () => null,
      storeUrl: ({ signal }) => {
        signals.push(signal)
        return new Promise<MediaRef | null>(() => undefined)
      },
    }
    const body = await storePictures({
      body: bodyWith('https://provider.test/tmp/shot.png'),
      pictures,
      timers: expiringTimers,
      timeoutMs: 15_000,
    })

    expect(partOf(body)).toEqual([
      { type: 'text', text: '[picture not kept: the store timed out: shot]' },
    ])
    expect(signals.map((signal) => signal.aborted)).toEqual([true])
  })
})
