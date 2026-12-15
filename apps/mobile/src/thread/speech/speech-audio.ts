import type { ISpeechAudio, ISpeechAudioEvents } from '@dltech/atlas-client/speech'
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio'

const PLAYBACK_MODE = { allowsRecording: false, playsInSilentMode: true }

const STATUS_INTERVAL_MS = 250

export const createExpoSpeechAudio = (events: ISpeechAudioEvents): ISpeechAudio => {
  let player: AudioPlayer | null = null
  let subscription: { remove(): void } | null = null

  const ensure = (): AudioPlayer => {
    if (player !== null) return player
    const created = createAudioPlayer(null, { updateInterval: STATUS_INTERVAL_MS })
    subscription = created.addListener('playbackStatusUpdate', (status) => {
      if (status.duration > 0) events.onDuration({ durationMs: status.duration * 1000 })
      if (status.didJustFinish) {
        events.onEnded()
        return
      }
      if (status.playing) events.onProgress({ elapsedMs: status.currentTime * 1000 })
    })
    player = created
    return created
  }

  return {
    play: ({ url, rate, fromMs }) => {
      const target = ensure()
      void setAudioModeAsync(PLAYBACK_MODE).catch(() => undefined)
      target.replace({ uri: url })
      target.setPlaybackRate(rate, 'high')
      target.play()
      if (fromMs > 0) void target.seekTo(fromMs / 1000).catch(() => undefined)
    },
    pause: () => player?.pause(),
    setRate: ({ rate }) => player?.setPlaybackRate(rate, 'high'),
    stop: () => player?.pause(),
    dispose: () => {
      subscription?.remove()
      subscription = null
      player?.remove()
      player = null
    },
  }
}
