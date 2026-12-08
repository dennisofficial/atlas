import {
  ETurnStatus,
  PauseSignal,
  type LoopTurnRunner,
  type TurnOutcome,
} from '@dltech/atlas-agent'
import type { ControlPlane } from '@dltech/atlas-control'
import { toRunId } from '@dltech/atlas-core'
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

type Report = { sessionId: string; text: string; clientId?: string | undefined }

const runnerOf = (outcome: TurnOutcome): LoopTurnRunner =>
  ({
    runTurn: () => Promise.resolve(outcome),
    resume: () => Promise.resolve(outcome),
  }) as unknown as LoopTurnRunner

const setup = (row: { nested: boolean; spawnedBySessionId: string | null }) => {
  const reports: Report[] = []
  const plane = {
    readSession: async ({ sessionId }: { sessionId: string }) => ({
      sessionId,
      title: 'Fix login',
      ...row,
    }),
    reportToSpawner: async (report: Report) => {
      reports.push(report)
      return { inboxId: 1 }
    },
  } as unknown as ControlPlane
  const turns = new HeldTurns(depsOf({ plane }))
  return { reports, turns, log: new FakeLog(THREAD, []) }
}

const drive = async (args: {
  turns: HeldTurns
  log: FakeLog
  outcome: TurnOutcome
}): Promise<void> => {
  await args.turns.drive({
    runner: runnerOf(args.outcome),
    record: args.log,
    threadId: THREAD,
    pause: new PauseSignal(),
    resume: false,
  })
  await new Promise((resolve) => setTimeout(resolve, 0))
}

describe('relay a failed teammate turn to the spawner', () => {
  it('reports once with a key of the session and turn', async () => {
    const { reports, turns, log } = setup({ nested: true, spawnedBySessionId: 'parent-1' })

    await drive({ turns, log, outcome: FAILED })

    expect(reports).toEqual([
      {
        sessionId: 'session-turns',
        text: 'Teammate Fix login stopped: its turn failed. Check it, then restart it or take over its work.',
        clientId: 'teammate-turn-failed:session-turns:turn-event-1',
      },
    ])
  })

  it('reports nothing when the turn completed', async () => {
    const { reports, turns, log } = setup({ nested: true, spawnedBySessionId: 'parent-1' })

    await drive({ turns, log, outcome: { status: ETurnStatus.Completed, runId: RUN } })

    expect(reports).toEqual([])
  })

  it('reports nothing for a session that is not nested', async () => {
    const { reports, turns, log } = setup({ nested: false, spawnedBySessionId: 'parent-1' })

    await drive({ turns, log, outcome: FAILED })

    expect(reports).toEqual([])
  })
})
