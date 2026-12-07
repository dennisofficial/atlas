import {
  EContextTone,
  EEffort,
  contextPressure,
  contextToneOf,
  type ContextToneThresholds,
} from '@dltech/atlas-core'

import type { FooterItem } from '../ui/footer-item'
import {
  footerLayout,
  type FooterContext,
  type FooterEffort,
  type FooterLayout,
} from '../ui/footer-layout'
import type { SessionContextReading } from './session-view'

export const effortOf = (name: string): EEffort =>
  Object.values(EEffort).find((one) => one === name) ?? EEffort.Medium

export const footerContextOf = (args: {
  reading: SessionContextReading | null
  thresholds: ContextToneThresholds
}): FooterContext => {
  const { reading } = args
  if (reading === null || reading.used === null) {
    return { percent: null, tone: EContextTone.Unknown }
  }

  const pressure = contextPressure({ used: reading.used, window: reading.limit })
  const tone = contextToneOf({ used: reading.used, window: reading.limit, ...args.thresholds })
  return { percent: pressure.percent, tokensUsed: pressure.used, tone }
}

export const footerLayoutOf = (args: {
  width: number
  model: string
  effort: FooterEffort
  fast: boolean
  items: readonly FooterItem[]
  context: FooterContext
}): FooterLayout =>
  footerLayout({
    width: args.width,
    model: args.model,
    effort: args.effort,
    fast: args.fast,
    items: args.items,
    context: args.context,
  })
