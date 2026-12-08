import type { ControlPlane } from '@dltech/atlas-control'
import {
  ETurnCause,
  ETurnEndedBy,
  ETurnOutcome,
  TEAMMATE_RELAY_OWED_KIND,
  TEAMMATE_RELAY_PAID_KIND,
  teammateRelayOwedKeyOf,
  teammateRelayPaidKeyOf,
  toEventId,
  type RecordEvent,
  type RecordEventBody,
} from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { relayOwedTeammateFailuresOf, settleTeammateRelaysOf } from '../teammate-failure-relay'
import { AT, FakeLog, THREAD, depsOf } from './turn-log-fixture'

type Report = { sessionId: string; text: string; clientId?: string | undefined }

type Sent = { inboxId: number } | { refused: string }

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

const failedTurn = (turnId: string): RecordEventBody[] => [
  { type: 'turn-started', turnId, cause: ETurnCause.Input },
  { type: 'turn-ended', turnId, outcome: ETurnOutcome.Failed, by: ETurnEndedBy.Agent },
  { type: 'fact-recorded', key: teammateRelayOwedKeyOf(turnId), kind: TEAMMATE_RELAY_OWED_KIND },
]

const paidFor = (turnId: string): RecordEventBody => ({
  type: 'fact-recorded',
  key: teammateRelayPaidKeyOf(turnId),
  kind: TEAMMATE_RELAY_PAID_KIND,
})

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

const setup = (args: {
  bodies: readonly RecordEventBody[]
  nested?: boolean
  send?: () => Promise<Sent>
}) => {
  const reports: Report[] = []
  const plane = {
    readSession: async ({ sessionId }: { sessionId: string }) => ({
      sessionId,
      title: 'Fix login',
      nested: args.nested ?? true,
      spawnedBySessionId: 'parent-1',
    }),
    reportToSpawner: async (report: Report) => {
      reports.push(report)
      return args.send === undefined ? { inboxId: 1 } : args.send()
    },
  } as unknown as ControlPlane
  const log = new FakeLog(THREAD, eventsOf(args.bodies))
  const deps = depsOf({
    plane,
    timers: {
      now: () => Date.parse(AT),
      setTimeout: (handler: () => void, ms: number) => setTimeout(handler, ms),
      clearTimeout: (timer: unknown) => clearTimeout(timer as ReturnType<typeof setTimeout>),
      random: () => 0,
    },
  })
  return {
    reports,
    log,
    deps,
    relay: () => relayOwedTeammateFailuresOf({ deps, record: log }),
  }
}

const paidKeysOf = (log: FakeLog): string[] =>
  log.appended.flatMap((draft) =>
    draft.type === 'fact-recorded' && draft.kind === TEAMMATE_RELAY_PAID_KIND ? [draft.key] : [],
  )

describe('relay the owed teammate failures', () => {
  it('reports an owed turn with its key and records it paid', async () => {
    const { reports, log, relay } = setup({ bodies: failedTurn('turn-9') })

    relay()
    await tick()

    expect(reports).toEqual([
      {
        sessionId: 'session-turns',
        text: 'Teammate Fix login stopped: its turn failed. Check it, then restart it or take over its work.',
        clientId: 'teammate-turn-failed:session-turns:turn-9',
      },
    ])
    expect(paidKeysOf(log)).toEqual(['teammate-relay-paid:turn-9'])
  })

  it('reports every owed turn, even after a later turn completed', async () => {
    const { reports, relay } = setup({
      bodies: [
        ...failedTurn('turn-1'),
        ...failedTurn('turn-2'),
        { type: 'turn-started', turnId: 'turn-3', cause: ETurnCause.Input },
        {
          type: 'turn-ended',
          turnId: 'turn-3',
          outcome: ETurnOutcome.Completed,
          by: ETurnEndedBy.Agent,
        },
      ],
    })

    relay()
    await tick()

    expect(reports.map((report) => report.clientId)).toEqual([
      'teammate-turn-failed:session-turns:turn-1',
      'teammate-turn-failed:session-turns:turn-2',
    ])
  })

  it('reports nothing for a relay already paid', async () => {
    const { reports, relay } = setup({ bodies: [...failedTurn('turn-9'), paidFor('turn-9')] })

    relay()
    await tick()

    expect(reports).toEqual([])
  })

  it('reports one owed turn once while its post is in flight', async () => {
    const { reports, relay } = setup({
      bodies: failedTurn('turn-9'),
      send: () => new Promise<never>(() => {}),
    })

    relay()
    relay()
    await tick()

    expect(reports).toHaveLength(1)
  })

  it('pays without a post for a session that is not a nested teammate', async () => {
    const { reports, log, relay } = setup({ bodies: failedTurn('turn-9'), nested: false })

    relay()
    await tick()

    expect(reports).toEqual([])
    expect(paidKeysOf(log)).toEqual(['teammate-relay-paid:turn-9'])
  })

  it('pays when the spawner refuses the report', async () => {
    const { log, relay } = setup({
      bodies: failedTurn('turn-9'),
      send: async () => ({ refused: 'archived' }),
    })

    relay()
    await tick()

    expect(paidKeysOf(log)).toEqual(['teammate-relay-paid:turn-9'])
  })

  it('keeps the debt when the post throws', async () => {
    const { log, relay } = setup({
      bodies: failedTurn('turn-9'),
      send: () => Promise.reject(new Error('plane down')),
    })

    relay()
    await tick()

    expect(paidKeysOf(log)).toEqual([])
  })
})

describe('settle the teammate relays before a release', () => {
  it('waits for an owed relay to be paid', async () => {
    let deliver: (sent: Sent) => void = () => {}
    const { log, relay, deps } = setup({
      bodies: failedTurn('turn-9'),
      send: () => new Promise<Sent>((resolve) => (deliver = resolve)),
    })
    relay()
    await tick()
    let settled = false
    const settling = settleTeammateRelaysOf({ deps }).then(() => {
      settled = true
    })
    await tick()
    expect(settled).toBe(false)

    deliver({ inboxId: 1 })
    await settling

    expect(paidKeysOf(log)).toEqual(['teammate-relay-paid:turn-9'])
  })

  it('stops waiting for a relay that never settles', async () => {
    const { relay, deps } = setup({
      bodies: failedTurn('turn-9'),
      send: () => new Promise<never>(() => {}),
    })
    relay()

    await settleTeammateRelaysOf({ deps, waitMs: 5 })
  })
})
