import type { ControlPlane } from '@dltech/atlas-control'
import {
  ETurnCause,
  ETurnEndedBy,
  ETurnOutcome,
  toEventId,
  type RecordEvent,
  type RecordEventBody,
} from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { replayOwedTeammateFailureOf } from '../held-turn-notify'
import { AT, FakeLog, THREAD, depsOf } from './turn-log-fixture'

type Report = { sessionId: string; text: string; clientId?: string | undefined }

const eventsOf = (bodies: readonly RecordEventBody[]): RecordEvent[] =>
  bodies.map(
    (body, index) =>
      ({
        ...body,
        id: toEventId(`event-${String(index + 1)}`),
        seq: index + 1,
        at: AT,
        threadId: THREAD,
      }) as RecordEvent,
  )

const endedLog = (ending: { outcome: ETurnOutcome; operatorTurn?: boolean }): FakeLog =>
  new FakeLog(
    THREAD,
    eventsOf([
      { type: 'turn-started', turnId: 'turn-9', cause: ETurnCause.Input },
      {
        type: 'turn-ended',
        turnId: 'turn-9',
        outcome: ending.outcome,
        by: ETurnEndedBy.Agent,
        ...(ending.operatorTurn === undefined
          ? {}
          : { notify: { pending: [], operatorTurn: ending.operatorTurn } }),
      },
    ]),
  )

const replay = async (log: FakeLog): Promise<Report[]> => {
  const reports: Report[] = []
  const plane = {
    readSession: async ({ sessionId }: { sessionId: string }) => ({
      sessionId,
      title: 'Fix login',
      nested: true,
      spawnedBySessionId: 'parent-1',
    }),
    reportToSpawner: async (report: Report) => {
      reports.push(report)
      return { inboxId: 1 }
    },
  } as unknown as ControlPlane
  replayOwedTeammateFailureOf({ deps: depsOf({ plane }), record: log })
  await new Promise((resolve) => setTimeout(resolve, 0))
  return reports
}

describe('replay an owed teammate failure on takeover', () => {
  it('reports the last failed turn with the key the first host used', async () => {
    const reports = await replay(endedLog({ outcome: ETurnOutcome.Failed, operatorTurn: false }))

    expect(reports).toEqual([
      {
        sessionId: 'session-turns',
        text: 'Teammate Fix login stopped: its turn failed. Check it, then restart it or take over its work.',
        clientId: 'teammate-turn-failed:session-turns:turn-9',
      },
    ])
  })

  it('reports nothing when the last turn completed', async () => {
    const reports = await replay(endedLog({ outcome: ETurnOutcome.Completed, operatorTurn: false }))

    expect(reports).toEqual([])
  })

  it('reports nothing when the operator started the failed turn', async () => {
    const reports = await replay(endedLog({ outcome: ETurnOutcome.Failed, operatorTurn: true }))

    expect(reports).toEqual([])
  })

  it('reports nothing for an ending recorded without notify facts', async () => {
    const reports = await replay(endedLog({ outcome: ETurnOutcome.Failed }))

    expect(reports).toEqual([])
  })

  it('reports nothing before any turn ended', async () => {
    const reports = await replay(new FakeLog(THREAD, []))

    expect(reports).toEqual([])
  })
})
