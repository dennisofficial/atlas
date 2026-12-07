import { contextPressure, meterOfState, type RotationPendingAgent } from '@dltech/atlas-core'

import type { SessionRecord } from './record/record-adapter'

export type MeterReading = { used: number | null; window: number | null }

export const windowOrNull = (window: number | null): number | null =>
  window === null || window <= 0 ? null : window

const agentLineOf = (agent: RotationPendingAgent): string =>
  `${agent.agentId}${agent.agentType === undefined ? '' : ` (${agent.agentType})`}${agent.intent === undefined ? '' : `: ${agent.intent}`}`

export function rotationInstructionsOf(args: {
  instructions: string | undefined
  agents: readonly RotationPendingAgent[]
}): string | undefined {
  if (args.agents.length === 0) return args.instructions
  const running = `Sub-agents still running: ${args.agents.map(agentLineOf).join(', ')}. Their reports reach you after this rotation; wait for them instead of redoing their work.`
  return args.instructions === undefined ? running : `${args.instructions}\n\n${running}`
}

export function meterReadingOf(
  record: Pick<SessionRecord, 'eventCache'> | undefined,
): MeterReading {
  const meter = record === undefined ? undefined : meterOfState(record.eventCache().hostState())
  return { used: meter?.used ?? null, window: meter?.window ?? null }
}

export function percentOf(reading: MeterReading): { percent: number } | undefined {
  const { used, window } = reading
  if (used === null || window === null || window <= 0) return undefined
  return { percent: contextPressure({ used, window }).percent }
}
