import { useSpeech } from './speech-provider'
import { SpeechPlayerPill } from './speech-player-pill'

export const SpeechPillDock = () => {
  const speech = useSpeech()
  if (speech === undefined || speech.state.messageId === null) return null
  const { player } = speech
  return (
    <SpeechPlayerPill
      state={speech.state}
      onToggle={() => player.toggle()}
      onBack={() => player.back()}
      onForward={() => player.forward()}
      onSeekFraction={(fraction) => player.seekFraction({ fraction })}
      onRate={(rate) => player.setRate({ rate })}
      onClose={() => player.close()}
    />
  )
}
