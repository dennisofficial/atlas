import type { ISpeechAudio, ISpeechAudioEvents } from '@dltech/atlas-client/speech'

export function createSpeechAudio(events: ISpeechAudioEvents): ISpeechAudio {
  const element = new Audio()
  element.preload = 'auto'
  element.preservesPitch = true

  const handleTimeUpdate = () => {
    events.onProgress({ elapsedMs: element.currentTime * 1000 })
  }
  const handleLoaded = () => {
    events.onDuration({
      durationMs: Number.isFinite(element.duration) ? element.duration * 1000 : 0,
    })
  }
  const handleEnded = () => {
    events.onEnded()
  }
  const handleError = () => {
    events.onError({ error: new Error('The audio did not play.') })
  }

  element.addEventListener('timeupdate', handleTimeUpdate)
  element.addEventListener('loadedmetadata', handleLoaded)
  element.addEventListener('ended', handleEnded)
  element.addEventListener('error', handleError)

  return {
    play({ url, rate, fromMs }) {
      if (element.src !== url) element.src = url
      element.playbackRate = rate
      const seconds = fromMs / 1000
      if (seconds > 0 && Math.abs(element.currentTime - seconds) > 0.05)
        element.currentTime = seconds
      element.play().catch((error: unknown) => {
        events.onError({ error })
      })
    },
    pause() {
      element.pause()
    },
    setRate({ rate }) {
      element.playbackRate = rate
    },
    stop() {
      element.pause()
      element.currentTime = 0
    },
    dispose() {
      element.pause()
      element.removeEventListener('timeupdate', handleTimeUpdate)
      element.removeEventListener('loadedmetadata', handleLoaded)
      element.removeEventListener('ended', handleEnded)
      element.removeEventListener('error', handleError)
      element.src = ''
    },
  }
}
