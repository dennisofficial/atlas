import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'
import type { Root } from 'react-dom/client'

import { SpeechPlayerController } from '@dltech/atlas-client/speech'
import { DEFAULT_SPEECH_VOICE, ESpeechVoice, type TSpeechRate } from '@dltech/atlas-core'

import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'

import { useSpeechController } from '../use-speech-player'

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

type Holder = { controller: SpeechPlayerController | null }

function Host({
  rate,
  voice,
  onRateChange,
  holder,
}: {
  rate: TSpeechRate
  voice: ESpeechVoice
  onRateChange: (rate: TSpeechRate) => void
  holder: Holder
}) {
  holder.controller = useSpeechController({ rate, voice, onRateChange, onFailure: () => {} })
  return null
}

const mount = async (): Promise<Root> => {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  return root
}

const render = async (root: Root, node: React.ReactNode): Promise<void> => {
  await act(async () => root.render(node))
}

describe('useSpeechController', () => {
  it('pushes a changed rate into the controller once and writes it back once', async () => {
    const rates: TSpeechRate[] = []
    const holder: Holder = { controller: null }
    const onRateChange = (rate: TSpeechRate) => rates.push(rate)
    const root = await mount()
    await render(
      root,
      <Host rate={1} voice={DEFAULT_SPEECH_VOICE} onRateChange={onRateChange} holder={holder} />,
    )
    expect(holder.controller?.getState().rate).toBe(1)

    await render(
      root,
      <Host rate={1.5} voice={DEFAULT_SPEECH_VOICE} onRateChange={onRateChange} holder={holder} />,
    )

    expect(holder.controller?.getState().rate).toBe(1.5)
    expect(rates).toEqual([1.5])
    await act(async () => root.unmount())
  })

  it('pushes a changed voice into the controller', async () => {
    const setVoice = SpeechPlayerController.prototype.setVoice
    const calls: ESpeechVoice[] = []
    SpeechPlayerController.prototype.setVoice = function mockSetVoice(
      this: SpeechPlayerController,
      args: { voice: ESpeechVoice },
    ) {
      calls.push(args.voice)
      return setVoice.call(this, args)
    }
    const holder: Holder = { controller: null }
    const root = await mount()
    await render(
      root,
      <Host rate={1} voice={ESpeechVoice.Harper} onRateChange={() => {}} holder={holder} />,
    )
    calls.length = 0

    await render(
      root,
      <Host rate={1} voice={ESpeechVoice.Ethan} onRateChange={() => {}} holder={holder} />,
    )

    expect(calls).toContain(ESpeechVoice.Ethan)
    SpeechPlayerController.prototype.setVoice = setVoice
    await act(async () => root.unmount())
  })
})
