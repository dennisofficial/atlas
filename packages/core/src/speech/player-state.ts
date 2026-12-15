import { ESpeechSegment } from './keyer'
import type { ISpeechSegment } from './segments'

export const SPEECH_RATES = [1, 1.25, 1.5, 1.75, 2] as const
export type TSpeechRate = (typeof SPEECH_RATES)[number]
export const DEFAULT_SPEECH_RATE: TSpeechRate = 1.5
export const SPEECH_WORDS_PER_SECOND = 2.6
export const SPEECH_RESTART_THRESHOLD_MS = 1500

export enum ESpeechClip {
  Idle = 'idle',
  Loading = 'loading',
  Ready = 'ready',
  Failed = 'failed',
}

export interface ISpeechPlayerState {
  messageId: string | null
  segments: readonly ISpeechSegment[]
  index: number
  elapsedMs: number
  playing: boolean
  rate: TSpeechRate
  clips: readonly ESpeechClip[]
  durationsMs: readonly (number | undefined)[]
}

const CODE_SEGMENT_MS = 1600

const wordCount = (text: string): number => text.split(/\s+/).filter((word) => word !== '').length

export function initialSpeechPlayerState(args: { rate: TSpeechRate }): ISpeechPlayerState {
  return {
    messageId: null,
    segments: [],
    index: 0,
    elapsedMs: 0,
    playing: false,
    rate: args.rate,
    clips: [],
    durationsMs: [],
  }
}

export function segmentDurationMs(state: ISpeechPlayerState, index: number): number {
  const real = state.durationsMs[index]
  if (real !== undefined) return real
  const segment = state.segments[index]
  if (!segment) return 0
  if (segment.kind !== ESpeechSegment.Prose) return CODE_SEGMENT_MS
  return Math.max(1200, (wordCount(segment.spoken) / SPEECH_WORDS_PER_SECOND) * 1000)
}

export function speechPositionMs(state: ISpeechPlayerState): number {
  let total = 0
  for (let i = 0; i < state.index; i += 1) total += segmentDurationMs(state, i)
  return total + state.elapsedMs
}

export function speechTotalMs(state: ISpeechPlayerState): number {
  let total = 0
  for (let i = 0; i < state.segments.length; i += 1) total += segmentDurationMs(state, i)
  return total
}

export function speechTicks(state: ISpeechPlayerState): number[] {
  const total = speechTotalMs(state)
  if (total <= 0) return []
  const ticks: number[] = []
  let start = 0
  for (let i = 1; i < state.segments.length; i += 1) {
    start += segmentDurationMs(state, i - 1)
    ticks.push(start / total)
  }
  return ticks
}

export function speechSeekIndexAt(state: ISpeechPlayerState, fraction: number): number {
  if (state.segments.length === 0) return 0
  const total = speechTotalMs(state)
  const clamped = Math.min(1, Math.max(0, fraction))
  const point = clamped * total
  let start = 0
  for (let i = 0; i < state.segments.length; i += 1) {
    const end = start + segmentDurationMs(state, i)
    if (point < end) return i
    start = end
  }
  return state.segments.length - 1
}

export function clipsToFetch(state: ISpeechPlayerState, args: { ahead?: number } = {}): number[] {
  const ahead = args.ahead ?? 3
  const indexes: number[] = []
  for (let i = state.index; i <= state.index + ahead && i < state.segments.length; i += 1) {
    if (state.clips[i] === ESpeechClip.Idle) indexes.push(i)
  }
  return indexes
}

const keyIndexCache = new WeakMap<readonly ISpeechSegment[], Map<string, number>>()

const keyIndexMap = (segments: readonly ISpeechSegment[]): Map<string, number> => {
  const cached = keyIndexCache.get(segments)
  if (cached) return cached
  const map = new Map<string, number>()
  segments.forEach((segment, index) => {
    if (!map.has(segment.key)) map.set(segment.key, index)
  })
  keyIndexCache.set(segments, map)
  return map
}

export function activeSpeechKey(state: ISpeechPlayerState): string | null {
  if (state.messageId === null) return null
  return state.segments[state.index]?.key ?? null
}

export function isSpeechKeyDone(state: ISpeechPlayerState, key: string): boolean {
  const index = keyIndexMap(state.segments).get(key)
  return index !== undefined && index < state.index
}

export function nextSpeechRate(rate: TSpeechRate, direction: 1 | -1): TSpeechRate {
  const at = SPEECH_RATES.indexOf(rate)
  const next = Math.min(SPEECH_RATES.length - 1, Math.max(0, at + direction))
  return SPEECH_RATES[next] as TSpeechRate
}
