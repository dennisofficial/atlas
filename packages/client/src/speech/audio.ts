import type { ESpeechVoice } from '@dltech/atlas-core'

export interface ISpeechAudioEvents {
  onProgress(args: { elapsedMs: number }): void
  onDuration(args: { durationMs: number }): void
  onEnded(): void
  onError(args: { error: unknown }): void
}

export interface ISpeechAudio {
  play(args: { url: string; rate: number; fromMs: number }): void
  pause(): void
  setRate(args: { rate: number }): void
  stop(): void
  dispose(): void
}

export type SpeechSynthesize = (args: {
  text: string
  voice: ESpeechVoice
}) => Promise<{ url: string }>
