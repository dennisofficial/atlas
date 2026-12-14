import { z } from 'zod'

export enum EEffortLevel {
  Off = 'off',
  Minimal = 'minimal',
  Low = 'low',
  Medium = 'medium',
  High = 'high',
  XHigh = 'xhigh',
  Max = 'max',
}

export enum EVerdictTiming {
  FailFast = 'fail-fast',
  Settled = 'settled',
}

export enum ETheme {
  Dark = 'dark',
  Light = 'light',
  System = 'system',
}

export enum EFileIconStyle {
  Monochrome = 'monochrome',
  Color = 'color',
}

export enum EClassifierModeWire {
  Off = 'off',
  Shadow = 'shadow',
  Nudge = 'nudge',
}

export enum EImageModelWire {
  Gemini31FlashImage = 'google/gemini-3.1-flash-image',
  Gemini3ProImage = 'google/gemini-3-pro-image',
  MaiImage27 = 'microsoft/mai-image-2.7',
  MaiImage27Flash = 'microsoft/mai-image-2.7-flash',
  GrokImagineImage20 = 'spacexai/grok-imagine-image-2.0',
}

export const DEFAULT_IMAGE_MODEL_WIRE = EImageModelWire.Gemini31FlashImage

export enum ESpeechVoice {
  Harper = 'harper',
  Ethan = 'ethan',
  Grant = 'grant',
  Sage = 'sage',
  Emily = 'emily',
  Harry = 'harry',
}

export const DEFAULT_SPEECH_VOICE = ESpeechVoice.Harper

export enum ESpeechRate {
  Normal = '1',
  OneAndQuarter = '1.25',
  OneAndHalf = '1.5',
  OneAndThreeQuarters = '1.75',
  Double = '2',
}

export const DEFAULT_SPEECH_RATE_SETTING = ESpeechRate.OneAndHalf

export const NOTIFY_EVENT_IDS = [
  'finished',
  'approval',
  'errored',
  'checks',
  'mention',
  'paused',
] as const

export const NOTIFY_CHANNEL_IDS = ['inApp', 'push', 'email'] as const

export const QUIET_HOUR_PATTERN = /^([01]\d|2[0-3]):00$/

export const speechVoiceSchema = z.enum(ESpeechVoice)

export const speechRateSchema = z.enum(ESpeechRate)

export const effortSchema = z.enum(EEffortLevel)

export const effortOrInheritSchema = z.union([z.literal(''), effortSchema])

export const SANDBOX_VCPU_SIZES = [
  1, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32,
] as const

export const DEFAULT_SANDBOX_VCPUS = 2

// https://www.agent37.com/docs/agents-api/instance-sizing.md — an Agent37 vm disk runs from 2 GB to
// 100 GB and only ever grows, so the sizes offered for a new pod start at the shipped default.
export const SANDBOX_DISK_GB_SIZES = [20, 30, 40, 60, 80, 100] as const

export const DEFAULT_SANDBOX_DISK_GB = 20

export const sandboxVcpusSchema = z
  .number()
  .int()
  .refine((value) => (SANDBOX_VCPU_SIZES as readonly number[]).includes(value), {
    message: 'must be 1 or an even number from 2 to 32',
  })

export const sandboxMemoryGbSchema = z.number().int().min(1).max(64)

export const sandboxDiskGbSchema = z
  .number()
  .int()
  .refine((value) => (SANDBOX_DISK_GB_SIZES as readonly number[]).includes(value), {
    message: 'must be 20, 30, 40, 60, 80 or 100 GB',
  })

function isModelRef(value: string): boolean {
  const separator = value.indexOf('/')
  if (separator < 0) return false
  return separator > 0 && separator < value.length - 1
}

export const modelRefSettingSchema = z
  .string()
  .refine((value) => value === '' || isModelRef(value), {
    message: 'must be empty or a provider/model reference',
  })
