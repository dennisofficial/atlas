import { testRender } from '@opentui/react/test-utils'
import { describe, expect, it } from 'bun:test'

import {
  ESpeechAction,
  ESpeechClip,
  initialSpeechPlayerState,
  type ISpeechPlayerState,
  speechPlayerReducer,
  speechSegmentsOf,
} from '@dltech/atlas-core'

import { grammarsReady, teardown } from '../../markdown/__tests__/harness'
import {
  LOADING_GLYPH,
  PAUSED_GLYPH,
  PLAYING_GLYPH,
  SpeechPlayerLine,
  SPEECH_HINTS,
  speechGlyphOf,
  speechSpansOf,
  speechTimesOf,
} from '../speech-player-line'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

await grammarsReady()

const opened = (args: { rate: 1 | 1.25 | 1.5 | 1.75 | 2 }): ISpeechPlayerState =>
  speechPlayerReducer(initialSpeechPlayerState({ rate: args.rate }), {
    type: ESpeechAction.Open,
    messageId: 'reply-1',
    segments: speechSegmentsOf('The first sentence here. The second one too.'),
    rate: args.rate,
  })

const withElapsed = (state: ISpeechPlayerState, elapsedMs: number): ISpeechPlayerState =>
  speechPlayerReducer(state, { type: ESpeechAction.Progress, elapsedMs })

describe('speechGlyphOf', () => {
  it('shows pause while playing, play while paused and a spinner while the clip loads', () => {
    const state = opened({ rate: 1.5 })
    expect(speechGlyphOf(state)).toBe(PLAYING_GLYPH)
    expect(speechGlyphOf(speechPlayerReducer(state, { type: ESpeechAction.Pause }))).toBe(
      PAUSED_GLYPH,
    )
    const loading = { ...state, clips: state.clips.map(() => ESpeechClip.Loading) }
    expect(speechGlyphOf(loading)).toBe(LOADING_GLYPH)
  })
})

describe('speechTimesOf', () => {
  it('divides both clocks by the rate, so the pair reads as listening time', () => {
    const normal = speechTimesOf(opened({ rate: 1 }))
    const fast = speechTimesOf(opened({ rate: 2 }))
    expect(normal.total).toBe('0:03')
    expect(fast.total).toBe('0:02')
    expect(normal.elapsed).toBe('0:00')
  })

  it('moves the elapsed clock with the progress the audio reports', () => {
    expect(speechTimesOf(withElapsed(opened({ rate: 1 }), 10_000)).elapsed).toBe('0:10')
  })
})

describe('speechSpansOf', () => {
  it('draws the glyph, both clocks, the rate chip, the sentence and the hints', () => {
    const state = opened({ rate: 1.5 })
    const text = speechSpansOf({ state, width: 160 })
      .map((span) => span.text)
      .join('')
    expect(text).toContain(PLAYING_GLYPH)
    expect(text).toContain('1.5×')
    expect(text).toContain(state.segments[0]?.display ?? 'missing')
    expect(text).toContain(SPEECH_HINTS)
  })

  it('clips the sentence to the room left on the line', () => {
    const spans = speechSpansOf({ state: opened({ rate: 1.5 }), width: 100 })
    const clip = spans[2]?.text ?? ''
    expect(clip.trimEnd().endsWith('…')).toBe(true)
    expect(clip.length).toBeLessThan(30)
  })

  it('drops the sentence entirely when the hints leave no room for it', () => {
    const spans = speechSpansOf({ state: opened({ rate: 1.5 }), width: 60 })
    expect(spans[2]?.text.trim()).toBe('')
  })
})

describe('SpeechPlayerLine', () => {
  it('renders one row carrying the times, the speed and the sentence', async () => {
    const state = withElapsed(opened({ rate: 1.5 }), 3_000)
    const setup = await testRender(
      <box flexDirection="column" width={160} height={3}>
        <SpeechPlayerLine state={state} width={160} />
      </box>,
      { width: 160, height: 3 },
    )
    try {
      await setup.flush()
      const lines = setup.captureCharFrame().split('\n')
      const row = lines.findIndex((line) => line.includes('1.5×'))
      expect(row).toBeGreaterThanOrEqual(0)
      expect(lines[row]).toContain('0:02 / 0:02')
      expect(lines[row]).toContain('The first sentence here.')
      expect(lines[row]?.includes('ctrl+s play') === true).toBe(true)
    } finally {
      await teardown(setup)
    }
  }, 30_000)
})
