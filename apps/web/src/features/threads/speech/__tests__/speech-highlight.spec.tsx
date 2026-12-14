import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act, useRef } from 'react'

import {
  ESpeechClip,
  ESpeechSegment,
  type ISpeechPlayerState,
  type TSpeechRate,
} from '@dltech/atlas-core'

import type { SpeechPlayerScope } from '../use-speech-player'
import { useSpeechHighlight } from '../use-speech-highlight'
import { useSpeechHotkeys } from '../use-speech-hotkeys'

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

const SEGMENTS = [
  { key: 's:first#0', kind: ESpeechSegment.Prose, display: 'First.', spoken: 'First.' },
  { key: 's:second#0', kind: ESpeechSegment.Prose, display: 'Second.', spoken: 'Second.' },
  { key: 's:third#0', kind: ESpeechSegment.Prose, display: 'Third.', spoken: 'Third.' },
]

const stateAt = (index: number): ISpeechPlayerState => ({
  messageId: 'm1',
  segments: SEGMENTS,
  index,
  elapsedMs: 0,
  playing: true,
  rate: 1.5 as TSpeechRate,
  clips: SEGMENTS.map(() => ESpeechClip.Ready),
  durationsMs: SEGMENTS.map(() => 1000),
})

const scopeOf = (args: {
  index: number
  seek?: (index: number) => void
  toggle?: () => void
}): SpeechPlayerScope => {
  const state = stateAt(args.index)
  const noop = () => {}
  return {
    available: true,
    state,
    rates: [1, 1.5, 2],
    notice: null,
    dismissNotice: noop,
    open: noop,
    toggle: args.toggle ?? noop,
    back: noop,
    forward: noop,
    seek: args.seek ?? noop,
    seekFraction: noop,
    setRate: noop,
    stepRate: noop,
    close: noop,
  }
}

const render = async (node: React.ReactNode): Promise<void> => {
  const { createRoot } = await import('react-dom/client')
  const container = document.createElement('div')
  document.body.append(container)
  await act(async () => createRoot(container).render(node))
}

const HIGHLIGHTED = ['First.', 'Second.', 'Third.']

function Highlighted({ scope }: { scope: SpeechPlayerScope }) {
  const root = useRef<HTMLDivElement | null>(null)
  useSpeechHighlight({ root, scope })
  return (
    <div ref={root}>
      <p>
        {HIGHLIGHTED.map((sentence, index) => (
          <span key={sentence} data-speech-key={SEGMENTS[index]?.key} data-speech-kind="prose">
            {sentence}
          </span>
        ))}
      </p>
    </div>
  )
}

function HotkeyHost({ scope }: { scope: SpeechPlayerScope }) {
  useSpeechHotkeys(scope)
  return <input aria-label="composer" />
}

const stateOf = (key: string): string | null => {
  const element = document.querySelector(`[data-speech-key="${key}"]`)
  return element?.getAttribute('data-speech-state') ?? null
}

describe('useSpeechHighlight', () => {
  it('marks the read sentences done and the current one active, and opens the root', async () => {
    await render(<Highlighted scope={scopeOf({ index: 1 })} />)
    expect(document.querySelector('[data-speech-open]')).not.toBeNull()
    expect(stateOf('s:first#0')).toBe('done')
    expect(stateOf('s:second#0')).toBe('active')
    expect(stateOf('s:third#0')).toBeNull()
  })

  it('seeks to the sentence that was clicked', async () => {
    const seeks: number[] = []
    await render(<Highlighted scope={scopeOf({ index: 0, seek: (index) => seeks.push(index) })} />)
    await act(async () =>
      document
        .querySelector('[data-speech-key="s:third#0"]')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true })),
    )
    expect(seeks).toEqual([2])
  })
})

describe('useSpeechHotkeys', () => {
  it('toggles on space and closes on escape while the player is open', async () => {
    const calls: string[] = []
    const scope = { ...scopeOf({ index: 0, toggle: () => calls.push('toggle') }) }
    await render(<HotkeyHost scope={scope} />)
    await act(async () =>
      window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true })),
    )
    expect(calls).toEqual(['toggle'])
  })

  it('leaves a text field alone', async () => {
    const calls: string[] = []
    const scope = { ...scopeOf({ index: 0, toggle: () => calls.push('toggle') }) }
    await render(<HotkeyHost scope={scope} />)
    const input = document.querySelector('input')
    await act(async () => {
      input?.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }))
    })
    expect(calls).toEqual([])
  })
})
