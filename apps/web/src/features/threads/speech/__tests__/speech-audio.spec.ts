import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

import { createSpeechAudio } from '../speech-audio'

let created: HTMLAudioElement[] = []

beforeAll(() => {
  registerDom()
  const Original = globalThis.Audio
  globalThis.Audio = class extends Original {
    constructor() {
      super()
      created.push(this)
    }
  }
})

afterAll(async () => {
  await unregisterDom()
})

afterEach(() => {
  created = []
})

const events = () => ({
  onProgress: () => undefined,
  onDuration: () => undefined,
  onEnded: () => undefined,
  onError: () => undefined,
})

const load = (element: HTMLAudioElement): void => {
  element.dispatchEvent(new Event('loadedmetadata'))
}

describe('createSpeechAudio', () => {
  it('restarts from the start when the same url plays again with fromMs 0', () => {
    const audio = createSpeechAudio(events())
    audio.play({ url: 'clip', rate: 1, fromMs: 5000 })
    const element = created[0] as HTMLAudioElement
    load(element)
    expect(element.currentTime).toBeCloseTo(5)

    audio.play({ url: 'clip', rate: 1, fromMs: 0 })
    load(element)
    expect(element.currentTime).toBeCloseTo(0)
  })

  it('seeks forward within the same clip', () => {
    const audio = createSpeechAudio(events())
    audio.play({ url: 'clip', rate: 1, fromMs: 0 })
    const element = created[0] as HTMLAudioElement
    load(element)

    audio.play({ url: 'clip', rate: 1, fromMs: 2500 })
    load(element)
    expect(element.currentTime).toBeCloseTo(2.5)
  })
})
