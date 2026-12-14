import { generateSpeech } from 'ai'
import { createGateway } from '@ai-sdk/gateway'
import { Module } from '@nestjs/common'

import { SpeechAudioStore } from './speech-audio-store'
import { SpeechRouter } from './speech.router'
import { SPEECH_SYNTHESIZER, SpeechService, type SpeechSynthesizer } from './speech.service'
import { VercelSpeechAudioStore } from './vercel-speech-audio-store'

const userGatewaySynthesizer: SpeechSynthesizer = async ({ apiKey, model, voice, text }) => {
  const result = await generateSpeech({
    model: createGateway({ apiKey }).speech(model),
    text,
    voice,
    outputFormat: 'mp3',
  })
  return result.audio.uint8Array
}

@Module({
  providers: [
    SpeechRouter,
    SpeechService,
    { provide: SPEECH_SYNTHESIZER, useValue: userGatewaySynthesizer },
    { provide: SpeechAudioStore, useClass: VercelSpeechAudioStore },
  ],
})
export class SpeechModule {}
