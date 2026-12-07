import {
  contextToneCaptionOf,
  contextToneOf,
  EContextTone,
  type ContextToneThresholds,
} from '@dltech/atlas-core'
import { EContextRingTone } from '@dltech/atlas-ui/ai/context'

const RING_TONE: Record<EContextTone, EContextRingTone> = {
  [EContextTone.Unknown]: EContextRingTone.Unknown,
  [EContextTone.Neutral]: EContextRingTone.Neutral,
  [EContextTone.Warning]: EContextRingTone.Warning,
  [EContextTone.Danger]: EContextRingTone.Danger,
}

export type ContextRingReading = {
  tone: EContextRingTone
  caption: string | null
}

export function contextRingReadingOf({
  used,
  window,
  thresholds,
}: {
  used: number | null
  window: number | null
  thresholds: ContextToneThresholds
}): ContextRingReading {
  const reading = { used, window, ...thresholds }
  return { tone: RING_TONE[contextToneOf(reading)], caption: contextToneCaptionOf(reading) }
}
