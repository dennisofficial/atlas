import { EAgentStatus, agentFailureOf } from '@dltech/atlas-core'
import { isActiveCrewStatus, type CrewRow } from '@dltech/atlas-plugin-crew/client'
import { crewElapsedOf } from '@dltech/atlas-session-details'

export enum ECrewGlyph {
  Working = 'working',
  NeedsAttention = 'needs-attention',
  Failed = 'failed',
  Settled = 'settled',
}

export type CrewRowView = {
  key: string
  agentId: string
  title: string
  meta: string
  failure: string | undefined
  elapsed: string | null
  glyph: ECrewGlyph
}

export const crewGlyphOf = (status: EAgentStatus): ECrewGlyph => {
  if (status === EAgentStatus.Running) return ECrewGlyph.Working
  if (status === EAgentStatus.WaitingForModel || status === EAgentStatus.Blocked) {
    return ECrewGlyph.NeedsAttention
  }
  if (status === EAgentStatus.Failed) return ECrewGlyph.Failed
  return ECrewGlyph.Settled
}

export const crewRowViewOf = (args: { row: CrewRow; now: number }): CrewRowView => {
  const { row, now } = args
  return {
    key: row.agentId,
    agentId: row.agentId,
    title: row.agentType,
    meta: row.intent,
    failure: agentFailureOf({ status: row.status, failureCause: row.failureCause }),
    elapsed: crewElapsedOf({ startedAt: row.startedAt, endedAt: row.endedAt, now }),
    glyph: crewGlyphOf(row.status),
  }
}

export const activeCrewCountOf = (rows: readonly CrewRow[]): number =>
  rows.filter((row) => isActiveCrewStatus(row.status)).length

export type TAgentHref = {
  pathname: '/agents/[agentId]'
  params: { agentId: string; sessionId: string }
}

export const agentHrefOf = (args: { agentId: string; sessionId: string }): TAgentHref => ({
  pathname: '/agents/[agentId]',
  params: { agentId: args.agentId, sessionId: args.sessionId },
})
