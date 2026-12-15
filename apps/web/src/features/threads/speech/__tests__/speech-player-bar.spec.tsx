import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test'
import { act } from 'react'
import type { Root } from 'react-dom/client'

import type { ISpeechPlayerState } from '@dltech/atlas-core'
import { SPEECH_RATES, type TSpeechRate } from '@dltech/atlas-core'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

import type { SpeechPlayerScope } from '../use-speech-player'

let currentScope: SpeechPlayerScope

mock.module('../speech-player-provider', () => ({
  useSpeechPlayer: () => currentScope,
}))

const { SpeechPlayerBar } = await import('../speech-player-bar')

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

afterAll(async () => {
  await unregisterDom()
})

afterEach(() => {
  document.body.innerHTML = ''
})

const stateOf = (messageId: string | null): ISpeechPlayerState => ({
  messageId,
  segments: [],
  index: 0,
  elapsedMs: 0,
  playing: false,
  rate: 1 as TSpeechRate,
  clips: [],
  durationsMs: [],
})

const scopeOf = (args: { messageId: string | null; notice: string | null }): SpeechPlayerScope => ({
  available: true,
  state: stateOf(args.messageId),
  rates: SPEECH_RATES,
  notice: args.notice,
  dismissNotice: () => {},
  open: () => {},
  toggle: () => {},
  back: () => {},
  forward: () => {},
  seek: () => {},
  seekFraction: () => {},
  setRate: () => {},
  stepRate: () => {},
  close: () => {},
})

const render = async (node: React.ReactNode): Promise<Root> => {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => root.render(node))
  return root
}

describe('SpeechPlayerBar', () => {
  it('shows the gateway key notice and its settings link even when no message is open', async () => {
    currentScope = scopeOf({
      messageId: null,
      notice: 'Add a gateway key to read replies aloud.',
    })
    const root = await render(<SpeechPlayerBar />)

    expect(document.body.textContent).toContain('Add a gateway key to read replies aloud.')
    const link = document.querySelector('a[href="/settings/providers"]')
    expect(link).not.toBeNull()
    expect(link?.textContent).toContain('Add a gateway key')
    await act(async () => root.unmount())
  })

  it('renders nothing when no message is open and there is no notice', async () => {
    currentScope = scopeOf({ messageId: null, notice: null })
    const root = await render(<SpeechPlayerBar />)
    expect(document.body.textContent).toBe('')
    await act(async () => root.unmount())
  })
})
