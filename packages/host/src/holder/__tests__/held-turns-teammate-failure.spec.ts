import {
  ETurnStatus,
  PauseSignal,
  type LoopTurnRunner,
  type TurnOutcome,
} from '@dltech/atlas-agent'
import type { ControlPlane } from '@dltech/atlas-control'
import { TEAMMATE_RELAY_OWED_KIND, toRunId } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { HeldTurns } from '../held-turns'
import { FakeLog, THREAD, depsOf } from './turn-log-fixture'

const RUN = toRunId('run-1')
const FAILED: TurnOutcome = {
  status: ETurnStatus.Failed,
  runId: RUN,
  message: 'boom',
  cause: 'boom',
}

const runnerOf = (outcome: TurnOutcome): LoopTurnRunner =>
  ({
    runTurn: () => Promise.resolve(outcome),
    resume: () => Promise.resolve(outcome),
  }) as unknown as LoopTurnRunner

const appendedOf = async (outcome: TurnOutcome) => {
  const reports: unknown[] = []
  const plane = {
    readSession: async () => undefined,
    reportToSpawner: async (report: unknown) => {
      reports.push(report)
      return { inboxId: 1 }
    },
  } as unknown as ControlPlane
  const log = new FakeLog(THREAD, [])
  await new HeldTurns(depsOf({ plane })).drive({
    runner: runnerOf(outcome),
    record: log,
    threadId: THREAD,
    pause: new PauseSignal(),
    resume: false,
  })
  return log.appended
}

const owedFactsIn = (appended: Awaited<ReturnType<typeof appendedOf>>) =>
  appended.filter(
    (draft) => draft.type === 'fact-recorded' && draft.kind === TEAMMATE_RELAY_OWED_KIND,
  )

describe('owe the spawner a failed teammate turn', () => {
  it('records the relay as owed in the same append as the turn end', async () => {
    const appended = await appendedOf(FAILED)

    const ended = appended.findIndex((draft) => draft.type === 'turn-ended')
    expect(ended).toBeGreaterThanOrEqual(0)
    expect(owedFactsIn(appended)).toEqual([
      {
        type: 'fact-recorded',
        key: 'teammate-relay-owed:turn-event-1',
        kind: TEAMMATE_RELAY_OWED_KIND,
      },
    ])
  })

  it('owes nothing when the turn completed', async () => {
    const appended = await appendedOf({ status: ETurnStatus.Completed, runId: RUN })

    expect(owedFactsIn(appended)).toEqual([])
  })
})
