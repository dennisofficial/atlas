import { ETurnEndedBy, ETurnOutcome } from '../record/turns'
import { ENotifyMoment } from './moment'

export type TeammateFailureReport = { text: string; clientId: string }

export type EndedTurnFacts = {
  turnId: string
  outcome: ETurnOutcome
  by: ETurnEndedBy
  operatorTurn?: boolean
}

export type OwedTeammateFailure = {
  turnId: string
  ending: { outcome: ETurnOutcome; by: ETurnEndedBy }
}

const RELAYABLE_OUTCOMES: readonly ETurnOutcome[] = [ETurnOutcome.Failed, ETurnOutcome.Interrupted]

export const owedTeammateFailureOf = (
  lastEnded: EndedTurnFacts | undefined,
): OwedTeammateFailure | null => {
  if (lastEnded === undefined) return null
  if (lastEnded.operatorTurn !== false) return null
  if (!RELAYABLE_OUTCOMES.includes(lastEnded.outcome)) return null
  return { turnId: lastEnded.turnId, ending: { outcome: lastEnded.outcome, by: lastEnded.by } }
}

export const teammateFailureClientIdOf = (args: { sessionId: string; turnId: string }): string =>
  `teammate-turn-failed:${args.sessionId}:${args.turnId}`

export const teammateFailureReportOf = (args: {
  moment: ENotifyMoment | null
  operatorTurn: boolean
  nested: boolean
  spawnedBySessionId: string | null
  sessionId: string
  title: string | null
  turnId: string
}): TeammateFailureReport | null => {
  if (args.moment !== ENotifyMoment.TurnFailed) return null
  if (args.operatorTurn) return null
  if (!args.nested || args.spawnedBySessionId === null) return null
  const name = args.title ?? `session ${args.sessionId}`
  return {
    text: `Teammate ${name} stopped: its turn failed. Check it, then restart it or take over its work.`,
    clientId: teammateFailureClientIdOf({ sessionId: args.sessionId, turnId: args.turnId }),
  }
}
