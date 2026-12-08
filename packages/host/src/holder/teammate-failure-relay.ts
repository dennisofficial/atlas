import {
  ENotifyMoment,
  owedTeammateRelaysOfState,
  TEAMMATE_RELAY_PAID_KIND,
  teammateFailureReportOf,
  teammateRelayPaidKeyOf,
} from '@dltech/atlas-core'
import { logFieldsOf } from '@dltech/atlas-observability'

import type { HeldSessionDeps } from './held-session-deps'
import type { TurnLog } from './held-turns'

type RelayArgs = { deps: HeldSessionDeps; record: TurnLog }

export const TEAMMATE_RELAY_RELEASE_WAIT_MS = 15_000

const inFlightBySession = new WeakMap<HeldSessionDeps, Map<string, Promise<void>>>()

const inFlightOf = (deps: HeldSessionDeps): Map<string, Promise<void>> => {
  const known = inFlightBySession.get(deps)
  if (known !== undefined) return known
  const created = new Map<string, Promise<void>>()
  inFlightBySession.set(deps, created)
  return created
}

const pay = async (args: RelayArgs & { turnId: string }): Promise<void> => {
  await args.record.append({
    threadId: args.record.threadId,
    runId: args.deps.ids.nextRunId(),
    drafts: [
      {
        type: 'fact-recorded',
        key: teammateRelayPaidKeyOf(args.turnId),
        kind: TEAMMATE_RELAY_PAID_KIND,
      },
    ],
  })
}

const relayOne = async (args: RelayArgs & { turnId: string }): Promise<void> => {
  const row = await args.deps.plane.readSession({ sessionId: args.deps.sessionId })
  if (row === undefined) return
  const report = teammateFailureReportOf({
    moment: ENotifyMoment.TurnFailed,
    operatorTurn: false,
    nested: row.nested,
    spawnedBySessionId: row.spawnedBySessionId,
    sessionId: row.sessionId,
    title: row.title,
    turnId: args.turnId,
  })
  if (report !== null) {
    const sent = await args.deps.plane.reportToSpawner({
      sessionId: row.sessionId,
      text: report.text,
      clientId: report.clientId,
    })
    if ('refused' in sent) {
      args.deps.log?.info({
        source: 'holder.turn',
        message: `the spawner of ${row.sessionId} was not told about the failed turn: ${sent.refused}`,
      })
    }
  }
  await pay(args)
}

export const relayOwedTeammateFailuresOf = (args: RelayArgs): void => {
  const inFlight = inFlightOf(args.deps)
  for (const turnId of owedTeammateRelaysOfState(args.record.eventCache().hostState())) {
    if (inFlight.has(turnId)) continue
    const relayed = relayOne({ ...args, turnId })
      .catch((error: unknown) => {
        args.deps.log?.warn({
          source: 'holder.turn',
          message: `telling the spawner of ${args.deps.sessionId} about the failed turn failed`,
          ...logFieldsOf({ error }),
        })
      })
      .finally(() => inFlight.delete(turnId))
    inFlight.set(turnId, relayed)
  }
}

export const settleTeammateRelaysOf = async (args: {
  deps: HeldSessionDeps
  waitMs?: number
}): Promise<void> => {
  const pending = [...(inFlightBySession.get(args.deps)?.values() ?? [])]
  if (pending.length === 0) return
  await new Promise<void>((resolve) => {
    const timer = args.deps.timers.setTimeout(
      resolve,
      args.waitMs ?? TEAMMATE_RELAY_RELEASE_WAIT_MS,
    )
    void Promise.allSettled(pending).then(() => {
      args.deps.timers.clearTimeout(timer)
      resolve()
    })
  })
}
