import {
  ESpeechClip,
  initialSpeechPlayerState,
  type ISpeechPlayerState,
  segmentDurationMs,
  SPEECH_RESTART_THRESHOLD_MS,
  type TSpeechRate,
} from './player-state'
import type { ISpeechSegment } from './segments'

export enum ESpeechAction {
  Open = 'open',
  Toggle = 'toggle',
  Play = 'play',
  Pause = 'pause',
  Seek = 'seek',
  Back = 'back',
  Forward = 'forward',
  SetRate = 'setRate',
  Progress = 'progress',
  ClipLoading = 'clipLoading',
  ClipReady = 'clipReady',
  ClipFailed = 'clipFailed',
  Ended = 'ended',
  Close = 'close',
}

export type SpeechAction =
  | {
      type: ESpeechAction.Open
      messageId: string
      segments: readonly ISpeechSegment[]
      rate: TSpeechRate
    }
  | { type: ESpeechAction.Toggle }
  | { type: ESpeechAction.Play }
  | { type: ESpeechAction.Pause }
  | { type: ESpeechAction.Seek; index: number }
  | { type: ESpeechAction.Back }
  | { type: ESpeechAction.Forward }
  | { type: ESpeechAction.SetRate; rate: TSpeechRate }
  | { type: ESpeechAction.Progress; elapsedMs: number }
  | { type: ESpeechAction.ClipLoading; index: number }
  | { type: ESpeechAction.ClipReady; index: number; durationMs: number }
  | { type: ESpeechAction.ClipFailed; index: number }
  | { type: ESpeechAction.Ended }
  | { type: ESpeechAction.Close }

const clampIndex = (state: ISpeechPlayerState, index: number): number =>
  Math.min(state.segments.length - 1, Math.max(0, index))

const withClip = (
  state: ISpeechPlayerState,
  index: number,
  clip: ESpeechClip,
): ISpeechPlayerState => {
  const clips = [...state.clips]
  clips[index] = clip
  return { ...state, clips }
}

const openOver = (
  state: ISpeechPlayerState,
  args: { messageId: string; segments: readonly ISpeechSegment[]; rate: TSpeechRate },
): ISpeechPlayerState => {
  if (state.messageId === args.messageId) return { ...state, playing: !state.playing }
  return {
    messageId: args.messageId,
    segments: args.segments,
    index: 0,
    elapsedMs: 0,
    playing: true,
    rate: args.rate,
    clips: args.segments.map(() => ESpeechClip.Idle),
    durationsMs: args.segments.map(() => undefined),
  }
}

const advance = (state: ISpeechPlayerState, midPlaying: boolean): ISpeechPlayerState => {
  if (state.index >= state.segments.length - 1) {
    return { ...state, playing: false, elapsedMs: segmentDurationMs(state, state.index) }
  }
  return { ...state, index: state.index + 1, elapsedMs: 0, playing: midPlaying }
}

export function speechPlayerReducer(
  state: ISpeechPlayerState,
  action: SpeechAction,
): ISpeechPlayerState {
  if (action.type === ESpeechAction.Open) return openOver(state, action)
  if (action.type === ESpeechAction.Close) return initialSpeechPlayerState({ rate: state.rate })
  if (action.type === ESpeechAction.SetRate) return { ...state, rate: action.rate }
  if (action.type === ESpeechAction.Progress)
    return { ...state, elapsedMs: Math.max(0, action.elapsedMs) }
  if (action.type === ESpeechAction.ClipLoading)
    return withClip(state, action.index, ESpeechClip.Loading)
  if (action.type === ESpeechAction.ClipFailed)
    return withClip(state, action.index, ESpeechClip.Failed)
  if (action.type === ESpeechAction.ClipReady) {
    const durationsMs = [...state.durationsMs]
    durationsMs[action.index] = action.durationMs
    return { ...withClip(state, action.index, ESpeechClip.Ready), durationsMs }
  }
  if (state.messageId === null) return state
  if (action.type === ESpeechAction.Toggle) return { ...state, playing: !state.playing }
  if (action.type === ESpeechAction.Play) return { ...state, playing: true }
  if (action.type === ESpeechAction.Pause) return { ...state, playing: false }
  if (action.type === ESpeechAction.Seek) {
    return { ...state, index: clampIndex(state, action.index), elapsedMs: 0, playing: true }
  }
  if (action.type === ESpeechAction.Back) {
    if (state.elapsedMs > SPEECH_RESTART_THRESHOLD_MS) return { ...state, elapsedMs: 0 }
    return { ...state, index: clampIndex(state, state.index - 1), elapsedMs: 0 }
  }
  if (action.type === ESpeechAction.Forward) return advance(state, state.playing)
  if (action.type === ESpeechAction.Ended) return advance(state, true)
  return state
}
