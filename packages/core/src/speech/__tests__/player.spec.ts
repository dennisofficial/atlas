import { describe, expect, it } from 'bun:test'

import { ESpeechSegment } from '../keyer'
import type { ISpeechSegment } from '../segments'

import {
  activeSpeechKey,
  clipsToFetch,
  DEFAULT_SPEECH_RATE,
  ESpeechAction,
  ESpeechClip,
  initialSpeechPlayerState,
  isSpeechKeyDone,
  nextSpeechRate,
  segmentDurationMs,
  speechPlayerReducer,
  speechPositionMs,
  speechSeekIndexAt,
  speechTicks,
  speechTotalMs,
  type ISpeechPlayerState,
} from '../player'

const segments: ISpeechSegment[] = [
  { key: 's:a#0', kind: ESpeechSegment.Prose, display: 'a', spoken: 'one two three' },
  { key: 's:b#0', kind: ESpeechSegment.Prose, display: 'b', spoken: 'four five' },
  { key: 's:c#0', kind: ESpeechSegment.Prose, display: 'c', spoken: 'six' },
]

const open = (): ISpeechPlayerState =>
  speechPlayerReducer(initialSpeechPlayerState({ rate: DEFAULT_SPEECH_RATE }), {
    type: ESpeechAction.Open,
    messageId: 'm1',
    segments,
    rate: DEFAULT_SPEECH_RATE,
  })

const withDurations = (): ISpeechPlayerState => {
  let state = open()
  state = speechPlayerReducer(state, { type: ESpeechAction.ClipReady, index: 0, durationMs: 1000 })
  state = speechPlayerReducer(state, { type: ESpeechAction.ClipReady, index: 1, durationMs: 2000 })
  state = speechPlayerReducer(state, { type: ESpeechAction.ClipReady, index: 2, durationMs: 3000 })
  return state
}

describe('speechPlayerReducer', () => {
  it('starts closed', () => {
    const state = initialSpeechPlayerState({ rate: 1.5 })
    expect(state.messageId).toBeNull()
    expect(state.playing).toBe(false)
    expect(state.segments).toEqual([])
  })

  it('opens on the first segment and plays', () => {
    const state = open()
    expect(state.messageId).toBe('m1')
    expect(state.index).toBe(0)
    expect(state.playing).toBe(true)
    expect(state.clips).toEqual([ESpeechClip.Idle, ESpeechClip.Idle, ESpeechClip.Idle])
    expect(state.durationsMs).toEqual([undefined, undefined, undefined])
  })

  it('toggles playing when the same message opens again', () => {
    let state = open()
    state = speechPlayerReducer(state, {
      type: ESpeechAction.Open,
      messageId: 'm1',
      segments,
      rate: 1.5,
    })
    expect(state.playing).toBe(false)
    expect(state.index).toBe(0)
  })

  it('toggles, plays and pauses', () => {
    let state = speechPlayerReducer(open(), { type: ESpeechAction.Pause })
    expect(state.playing).toBe(false)
    state = speechPlayerReducer(state, { type: ESpeechAction.Toggle })
    expect(state.playing).toBe(true)
    state = speechPlayerReducer(state, { type: ESpeechAction.Pause })
    state = speechPlayerReducer(state, { type: ESpeechAction.Play })
    expect(state.playing).toBe(true)
  })

  it('seeks to a clamped index and restarts there playing', () => {
    let state = speechPlayerReducer(open(), { type: ESpeechAction.Seek, index: 99 })
    expect(state.index).toBe(2)
    expect(state.elapsedMs).toBe(0)
    expect(state.playing).toBe(true)
    state = speechPlayerReducer(state, { type: ESpeechAction.Seek, index: -5 })
    expect(state.index).toBe(0)
  })

  it('back restarts the current segment past the threshold, else goes back one', () => {
    let state = { ...withDurations(), index: 1, elapsedMs: 2000 }
    state = speechPlayerReducer(state, { type: ESpeechAction.Back })
    expect(state.index).toBe(1)
    expect(state.elapsedMs).toBe(0)

    state = { ...state, elapsedMs: 1000 }
    state = speechPlayerReducer(state, { type: ESpeechAction.Back })
    expect(state.index).toBe(0)
    expect(state.elapsedMs).toBe(0)
  })

  it('forward moves on but stops at the end', () => {
    let state = { ...withDurations(), index: 0, elapsedMs: 0, playing: true }
    state = speechPlayerReducer(state, { type: ESpeechAction.Forward })
    expect(state.index).toBe(1)
    expect(state.playing).toBe(true)
    state = speechPlayerReducer({ ...state, index: 2 }, { type: ESpeechAction.Forward })
    expect(state.index).toBe(2)
    expect(state.playing).toBe(false)
    expect(state.elapsedMs).toBe(3000)
  })

  it('ended advances and keeps playing, or stops on the last segment', () => {
    let state = { ...withDurations(), index: 0, playing: true }
    state = speechPlayerReducer(state, { type: ESpeechAction.Ended })
    expect(state.index).toBe(1)
    expect(state.playing).toBe(true)
    state = { ...state, index: 2 }
    state = speechPlayerReducer(state, { type: ESpeechAction.Ended })
    expect(state.playing).toBe(false)
    expect(state.elapsedMs).toBe(3000)
  })

  it('close resets but keeps the rate', () => {
    let state = speechPlayerReducer(open(), { type: ESpeechAction.SetRate, rate: 2 })
    state = speechPlayerReducer(state, { type: ESpeechAction.Close })
    expect(state.messageId).toBeNull()
    expect(state.rate).toBe(2)
    expect(state.segments).toEqual([])
  })

  it('tracks clip load, ready and failed states', () => {
    let state = open()
    state = speechPlayerReducer(state, { type: ESpeechAction.ClipLoading, index: 0 })
    expect(state.clips[0]).toBe(ESpeechClip.Loading)
    state = speechPlayerReducer(state, {
      type: ESpeechAction.ClipReady,
      index: 0,
      durationMs: 1234,
    })
    expect(state.clips[0]).toBe(ESpeechClip.Ready)
    expect(state.durationsMs[0]).toBe(1234)
    state = speechPlayerReducer(state, { type: ESpeechAction.ClipFailed, index: 1 })
    expect(state.clips[1]).toBe(ESpeechClip.Failed)
  })
})

describe('player selectors', () => {
  it('estimates a prose duration from its words, floored at 1200 ms', () => {
    const state = open()
    expect(segmentDurationMs(state, 0)).toBe(1200)
    expect(segmentDurationMs(state, 2)).toBe(1200)
  })

  it('uses a real duration once loaded and 1600 ms for blocks', () => {
    const state = withDurations()
    expect(segmentDurationMs(state, 1)).toBe(2000)
    const codeState = speechPlayerReducer(initialSpeechPlayerState({ rate: 1.5 }), {
      type: ESpeechAction.Open,
      messageId: 'm',
      segments: [{ key: 'code#0', kind: ESpeechSegment.Code, display: 'x', spoken: 'x' }],
      rate: 1.5,
    })
    expect(segmentDurationMs(codeState, 0)).toBe(1600)
  })

  it('reports position, total and ticks', () => {
    const state = { ...withDurations(), index: 1, elapsedMs: 500 }
    expect(speechPositionMs(state)).toBe(1500)
    expect(speechTotalMs(state)).toBe(6000)
    expect(speechTicks(state)).toEqual([1000 / 6000, 3000 / 6000])
  })

  it('maps a timeline fraction to a segment', () => {
    const state = withDurations()
    expect(speechSeekIndexAt(state, 0)).toBe(0)
    expect(speechSeekIndexAt(state, 0.3)).toBe(1)
    expect(speechSeekIndexAt(state, 0.9)).toBe(2)
  })

  it('names the idle clips to fetch ahead', () => {
    let state = open()
    state = speechPlayerReducer(state, {
      type: ESpeechAction.ClipReady,
      index: 0,
      durationMs: 1000,
    })
    state = speechPlayerReducer(state, { type: ESpeechAction.ClipFailed, index: 1 })
    expect(clipsToFetch(state, { ahead: 3 })).toEqual([2])
    state = { ...state, index: 0, clips: [ESpeechClip.Ready, ESpeechClip.Idle, ESpeechClip.Idle] }
    expect(clipsToFetch(state, { ahead: 2 })).toEqual([1, 2])
  })

  it('reads the active key and whether an earlier key is done', () => {
    const state = { ...withDurations(), index: 2 }
    expect(activeSpeechKey(state)).toBe('s:c#0')
    expect(isSpeechKeyDone(state, 's:a#0')).toBe(true)
    expect(isSpeechKeyDone(state, 's:c#0')).toBe(false)
    expect(activeSpeechKey(initialSpeechPlayerState({ rate: 1.5 }))).toBeNull()
  })

  it('steps the rate within the ladder and clamps', () => {
    expect(nextSpeechRate(1.5, 1)).toBe(1.75)
    expect(nextSpeechRate(1.5, -1)).toBe(1.25)
    expect(nextSpeechRate(1, -1)).toBe(1)
    expect(nextSpeechRate(2, 1)).toBe(2)
  })
})
