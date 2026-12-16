import type { Event } from '@dltech/atlas-core'

import { StepMeter } from './step-meter'

export type ResumeSeed = {
  steps: number
  costUsd: number
  priced: boolean
  pending: readonly string[]
}

const pendingOf = (events: readonly Event[]): readonly string[] => {
  const open = new Set<string>()
  for (const event of events) {
    if (event.type === 'tool-called') open.add(event.callId)
    if (event.type === 'tool-result' || event.type === 'tool-denied') open.delete(event.callId)
  }
  return [...open]
}

export const resumeSeedOf = (events: readonly Event[]): ResumeSeed => {
  const boundary = events.findLastIndex((event) => event.type === 'user-said')
  const turn = boundary < 0 ? [] : events.slice(boundary + 1)
  const meter = new StepMeter()
  for (const event of turn) meter.observe(event)
  return {
    steps: meter.steps,
    costUsd: meter.costUsd,
    priced: meter.priced,
    pending: pendingOf(turn),
  }
}
