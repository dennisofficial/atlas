import { ETurnOutcome, teammateFailureReportOf, type ENotifyMoment } from '@dltech/atlas-core'
import { logFieldsOf } from '@dltech/atlas-observability'

import type { HeldSessionDeps } from './held-session-deps'
import type { TurnLog } from './held-turns'
import type { TurnEnding } from './turn-boundary'

type RelayArgs = {
  deps: HeldSessionDeps
  record: TurnLog
  ending: TurnEnding
  momentOf: () => ENotifyMoment | null
  operatorTurn: boolean
  turnId: string
}

const relay = async (args: RelayArgs): Promise<void> => {
  if (args.operatorTurn || args.ending.outcome === ETurnOutcome.Completed) return
  const moment = args.momentOf()
  if (moment === null) return
  const row = await args.deps.plane.readSession({ sessionId: args.deps.sessionId })
  if (row === undefined) return
  const report = teammateFailureReportOf({
    moment,
    operatorTurn: args.operatorTurn,
    nested: row.nested,
    spawnedBySessionId: row.spawnedBySessionId,
    sessionId: row.sessionId,
    title: row.title,
    turnId: args.turnId,
  })
  if (report === null) return
  const sent = await args.deps.plane.reportToSpawner({
    sessionId: row.sessionId,
    text: report.text,
    clientId: report.clientId,
  })
  if (!('refused' in sent)) return
  args.deps.log?.info({
    source: 'holder.turn',
    message: `the spawner of ${row.sessionId} was not told about the failed turn: ${sent.refused}`,
  })
}

export const relayTeammateFailureOf = (args: RelayArgs): void => {
  void relay(args).catch((error: unknown) => {
    args.deps.log?.warn({
      source: 'holder.turn',
      message: `telling the spawner of ${args.deps.sessionId} about the failed turn failed`,
      ...logFieldsOf({ error }),
    })
  })
}
