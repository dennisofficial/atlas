import { z } from 'zod'

export const DICTATION_MODEL = 'microsoft/mai-transcribe-2-streaming'

export const DICTATION_NEEDS_GATEWAY_KEY_CODE = 'dictation-needs-gateway-key'
export const DICTATION_NEEDS_GATEWAY_KEY_NOTICE = 'Dictation needs your own Vercel AI Gateway key.'

export const dictationTokenInputSchema = z.strictObject({})
export type DictationTokenInput = z.infer<typeof dictationTokenInputSchema>

export const dictationTokenReplySchema = z.object({
  token: z.string().min(1),
  url: z.url(),
  model: z.string().min(1),
})
export type DictationTokenReply = z.infer<typeof dictationTokenReplySchema>

export const dictationAvailabilityInputSchema = z.strictObject({})
export type DictationAvailabilityInput = z.infer<typeof dictationAvailabilityInputSchema>

export const dictationAvailabilityReplySchema = z.object({ available: z.boolean() })
export type DictationAvailabilityReply = z.infer<typeof dictationAvailabilityReplySchema>
