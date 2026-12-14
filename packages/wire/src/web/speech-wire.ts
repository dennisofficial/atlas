import { ESpeechVoice } from '@dltech/atlas-core'
import { z } from 'zod'

export { ESpeechRate, ESpeechVoice } from '@dltech/atlas-core'

export const SPEECH_MODEL = 'microsoft/mai-voice-2.1-flash'

export const SPEECH_NEEDS_GATEWAY_KEY_CODE = 'speech-needs-gateway-key'
export const SPEECH_NEEDS_GATEWAY_KEY_NOTICE = 'Read aloud needs your own Vercel AI Gateway key.'

export const SPEECH_MAX_TEXT_CHARS = 1500

export const speechAvailabilityInputSchema = z.strictObject({})
export type SpeechAvailabilityInput = z.infer<typeof speechAvailabilityInputSchema>

export const speechAvailabilityReplySchema = z.object({ available: z.boolean() })
export type SpeechAvailabilityReply = z.infer<typeof speechAvailabilityReplySchema>

export const speechSynthesizeInputSchema = z.strictObject({
  text: z.string().min(1).max(SPEECH_MAX_TEXT_CHARS),
  voice: z.enum(ESpeechVoice),
})
export type SpeechSynthesizeInput = z.infer<typeof speechSynthesizeInputSchema>

export const speechSynthesizeReplySchema = z.object({ url: z.url(), cached: z.boolean() })
export type SpeechSynthesizeReply = z.infer<typeof speechSynthesizeReplySchema>
