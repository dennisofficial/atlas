import {
  clipsToFetch,
  ESpeechAction,
  ESpeechClip,
  type ESpeechVoice,
  initialSpeechPlayerState,
  type ISpeechPlayerState,
  nextSpeechRate,
  segmentDurationMs,
  speechPlayerReducer,
  speechSeekIndexAt,
  speechSegmentsOf,
  type SpeechAction,
  type TSpeechRate,
} from '@dltech/atlas-core'

import type { ISpeechAudio, ISpeechAudioEvents, SpeechSynthesize } from './audio'
import { ESpeechFailure, isNeedsGatewayKeyError } from './failure'

export interface ISpeechControllerArgs {
  synthesize: SpeechSynthesize
  createAudio: (events: ISpeechAudioEvents) => ISpeechAudio
  rate: TSpeechRate
  voice: ESpeechVoice
  onFailure?: (args: { failure: ESpeechFailure; message: string }) => void
  onRateChange?: (args: { rate: TSpeechRate }) => void
  prefetchAhead?: number | undefined
  concurrency?: number | undefined
}

const DEFAULT_PREFETCH_AHEAD = 3
const DEFAULT_CONCURRENCY = 2
const FAILURES_BEFORE_UNAVAILABLE = 3

const messageOf = (error: unknown): string =>
  error instanceof Error && error.message !== '' ? error.message : 'Read aloud is unavailable.'

export class SpeechPlayerController {
  private readonly synthesize: SpeechSynthesize
  private readonly onFailure: ISpeechControllerArgs['onFailure']
  private readonly onRateChange: ISpeechControllerArgs['onRateChange']
  private readonly ahead: number
  private readonly concurrency: number
  private readonly audio: ISpeechAudio
  private readonly listeners = new Set<() => void>()
  private voice: ESpeechVoice
  private state: ISpeechPlayerState
  private urls = new Map<number, string>()
  private generation = 0
  private inFlight = 0
  private failures = 0
  private audioIndex: number | null = null
  private audioPlaying = false
  private disposed = false

  constructor(args: ISpeechControllerArgs) {
    this.synthesize = args.synthesize
    this.onFailure = args.onFailure
    this.onRateChange = args.onRateChange
    this.ahead = args.prefetchAhead ?? DEFAULT_PREFETCH_AHEAD
    this.concurrency = args.concurrency ?? DEFAULT_CONCURRENCY
    this.voice = args.voice
    this.state = initialSpeechPlayerState({ rate: args.rate })
    this.audio = args.createAudio({
      onProgress: (progress) => this.handleProgress(progress),
      onDuration: (duration) => this.handleDuration(duration),
      onEnded: () => this.handleEnded(),
      onError: (error) => this.handleError(error),
    })
  }

  getState(): ISpeechPlayerState {
    return this.state
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  open(args: { messageId: string; markdown: string }): void {
    if (this.state.messageId === args.messageId) {
      this.toggle()
      return
    }
    this.generation += 1
    this.urls = new Map()
    this.inFlight = 0
    this.failures = 0
    this.audioIndex = null
    this.audioPlaying = false
    this.audio.stop()
    this.update({
      type: ESpeechAction.Open,
      messageId: args.messageId,
      segments: speechSegmentsOf(args.markdown),
      rate: this.state.rate,
    })
    this.pump()
  }

  toggle(): void {
    this.update({ type: ESpeechAction.Toggle })
    this.pump()
  }

  play(): void {
    this.update({ type: ESpeechAction.Play })
    this.pump()
  }

  pause(): void {
    this.update({ type: ESpeechAction.Pause })
  }

  close(): void {
    this.generation += 1
    this.urls = new Map()
    this.inFlight = 0
    this.failures = 0
    this.audioIndex = null
    this.audioPlaying = false
    this.audio.stop()
    this.update({ type: ESpeechAction.Close })
  }

  seek(args: { index: number }): void {
    this.resetPlayback()
    this.update({ type: ESpeechAction.Seek, index: args.index })
    this.pump()
  }

  seekFraction(args: { fraction: number }): void {
    this.seek({ index: speechSeekIndexAt(this.state, args.fraction) })
  }

  back(): void {
    this.resetPlayback()
    this.update({ type: ESpeechAction.Back })
    this.pump()
  }

  forward(): void {
    this.resetPlayback()
    this.update({ type: ESpeechAction.Forward })
    this.pump()
  }

  setRate(args: { rate: TSpeechRate }): void {
    this.update({ type: ESpeechAction.SetRate, rate: args.rate })
    this.audio.setRate({ rate: args.rate })
    this.onRateChange?.({ rate: args.rate })
  }

  stepRate(args: { direction: 1 | -1 }): void {
    this.setRate({ rate: nextSpeechRate(this.state.rate, args.direction) })
  }

  setVoice(args: { voice: ESpeechVoice }): void {
    if (args.voice === this.voice) return
    this.voice = args.voice
    this.generation += 1
    this.urls = new Map()
    this.inFlight = 0
    this.failures = 0
    this.state = { ...this.state, clips: this.state.clips.map(() => ESpeechClip.Idle) }
    this.emit()
    this.pump()
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.generation += 1
    this.listeners.clear()
    this.audio.dispose()
  }

  private handleProgress(args: { elapsedMs: number }): void {
    if (!this.audioPlaying || this.audioIndex !== this.state.index) return
    this.update({ type: ESpeechAction.Progress, elapsedMs: args.elapsedMs })
  }

  private handleDuration(args: { durationMs: number }): void {
    const index = this.audioIndex ?? this.state.index
    this.update({ type: ESpeechAction.ClipReady, index, durationMs: args.durationMs })
  }

  private handleEnded(): void {
    if (this.audioIndex === null) return
    this.audioPlaying = false
    this.audioIndex = null
    this.update({ type: ESpeechAction.Ended })
    this.pump()
  }

  private handleError(args: { error: unknown }): void {
    this.audioPlaying = false
    const index = this.audioIndex ?? this.state.index
    this.failClip({ index, error: args.error })
  }

  private resetPlayback(): void {
    if (this.audioPlaying) this.audio.pause()
    this.audioPlaying = false
    this.audioIndex = null
  }

  private update(action: SpeechAction): void {
    this.state = speechPlayerReducer(this.state, action)
    this.emit()
    this.drive()
  }

  private emit(): void {
    for (const listener of this.listeners) listener()
  }

  private drive(): void {
    if (this.disposed || this.state.messageId === null) return
    const { index, playing, rate, elapsedMs } = this.state
    const url = this.urls.get(index)
    if (playing) {
      if (url === undefined) return
      if (this.audioIndex !== index || !this.audioPlaying) {
        this.audioIndex = index
        this.audioPlaying = true
        this.audio.play({ url, rate, fromMs: elapsedMs })
      }
      return
    }
    if (this.audioPlaying) {
      this.audioPlaying = false
      this.audio.pause()
    }
  }

  private pump(): void {
    if (this.disposed || this.state.messageId === null) return
    for (const index of clipsToFetch(this.state, { ahead: this.ahead })) {
      if (this.inFlight >= this.concurrency) return
      void this.run(index)
    }
  }

  private async run(index: number): Promise<void> {
    const segment = this.state.segments[index]
    if (segment === undefined) return
    const generation = this.generation
    this.inFlight += 1
    this.update({ type: ESpeechAction.ClipLoading, index })
    try {
      const { url } = await this.synthesize({ text: segment.spoken, voice: this.voice })
      if (generation !== this.generation) return
      this.urls.set(index, url)
      this.failures = 0
      this.update({
        type: ESpeechAction.ClipReady,
        index,
        durationMs: segmentDurationMs(this.state, index),
      })
    } catch (error) {
      if (generation !== this.generation) return
      this.failClip({ index, error })
    } finally {
      if (generation === this.generation) {
        this.inFlight -= 1
        this.pump()
      }
    }
  }

  private failClip(args: { index: number; error: unknown }): void {
    this.urls.delete(args.index)
    if (isNeedsGatewayKeyError(args.error)) {
      this.close()
      this.onFailure?.({ failure: ESpeechFailure.NeedsGatewayKey, message: messageOf(args.error) })
      return
    }
    this.update({ type: ESpeechAction.ClipFailed, index: args.index })
    if (args.index !== this.state.index) {
      this.pump()
      return
    }
    this.failures += 1
    if (this.failures >= FAILURES_BEFORE_UNAVAILABLE) {
      this.update({ type: ESpeechAction.Pause })
      this.onFailure?.({ failure: ESpeechFailure.Unavailable, message: messageOf(args.error) })
      return
    }
    this.audioIndex = null
    this.update({ type: ESpeechAction.Forward })
    this.pump()
  }
}
