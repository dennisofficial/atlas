import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, afterEach, describe, expect, it } from 'bun:test'
import { act } from 'react'
import type { ReactNode } from 'react'

import { SpeechPlayer, type SpeechPlayerProps } from '../speech-player'

GlobalRegistrator.register()
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

afterAll(async () => {
  await GlobalRegistrator.unregister()
})

afterEach(() => {
  document.body.innerHTML = ''
})

const args = (): SpeechPlayerProps => ({
  playing: true,
  loading: false,
  positionMs: 60_000,
  totalMs: 120_000,
  ticks: [0.25, 0.5],
  rate: 2,
  rates: [1, 1.25, 1.5, 1.75, 2],
  title: 'Preview tunnel fix',
  onToggle: () => {},
  onBack: () => {},
  onForward: () => {},
  onSeekFraction: () => {},
  onRateChange: () => {},
  onClose: () => {},
})

const render = async (node: ReactNode): Promise<HTMLElement> => {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  await act(async () => createRoot(container).render(node))
  return container
}

const click = async (container: HTMLElement, label: string): Promise<void> => {
  await act(async () =>
    container
      .querySelector(`button[aria-label="${label}"]`)
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })),
  )
}

describe('SpeechPlayer', () => {
  it('renders both layouts with media time divided by the rate', async () => {
    const container = await render(<SpeechPlayer {...args()} />)
    const dock = container.querySelector('[data-speech-part="dock"][class*="speech-player-time"]')
    const pill = container.querySelector('[data-speech-part="pill"][class*="speech-player-time"]')
    expect(dock?.textContent).toBe('0:30 / 1:00')
    expect(pill?.textContent).toBe('-0:30')
    expect(
      container.querySelector('[data-speech-part="dock"][class*="speech-player-title"]')
        ?.textContent,
    ).toBe('Preview tunnel fix')
    expect(container.querySelectorAll('button[aria-label="Next sentence"]')).toHaveLength(1)
  })

  it('runs the transport handlers', async () => {
    const calls: string[] = []
    const container = await render(
      <SpeechPlayer
        {...args()}
        onToggle={() => calls.push('toggle')}
        onBack={() => calls.push('back')}
        onForward={() => calls.push('forward')}
        onClose={() => calls.push('close')}
      />,
    )
    await click(container, 'Pause')
    await click(container, 'Previous sentence')
    await click(container, 'Next sentence')
    await click(container, 'Stop reading')
    expect(calls).toEqual(['toggle', 'back', 'forward', 'close'])
  })

  it('shows a spinner in the play button while loading and a play icon when paused', async () => {
    const container = await render(<SpeechPlayer {...args()} playing={false} loading />)
    const play = container.querySelector('button[aria-label="Play"]')
    expect(play?.querySelector('.animate-spin')).not.toBeNull()
  })

  it('seeks by fraction on a track press and through the keyboard', async () => {
    const fractions: number[] = []
    const container = await render(
      <SpeechPlayer {...args()} onSeekFraction={(fraction) => fractions.push(fraction)} />,
    )
    const track = container.querySelector('[role="slider"]')
    expect(track?.getAttribute('aria-valuenow')).toBe('50')
    expect(track?.querySelectorAll('.speech-player-tick')).toHaveLength(2)

    Object.defineProperty(track as Element, 'getBoundingClientRect', {
      value: () => ({ left: 0, width: 200, top: 0, height: 22, right: 200, bottom: 22 }),
    })
    await act(async () => {
      track?.dispatchEvent(
        new MouseEvent('pointerdown', { bubbles: true, clientX: 50 }) as unknown as Event,
      )
    })
    await act(async () =>
      track?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
      ),
    )
    expect(fractions).toEqual([0.25, 0.52])
  })

  it('names the current rate on the speed chip', async () => {
    const container = await render(<SpeechPlayer {...args()} />)
    const chip = container.querySelector('button[aria-label="Playback speed"]')
    expect(chip?.textContent).toBe('2\u00d7')
    expect(chip?.getAttribute('aria-expanded')).toBe('false')
  })
})
