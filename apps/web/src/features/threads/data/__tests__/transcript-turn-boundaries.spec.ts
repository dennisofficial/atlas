import { describe, expect, it } from 'bun:test'

import type { TranscriptRow } from '../transcript-items'
import { ETurnKind, lastTurnEndedAt, turnsOf, type AgentTurn, type Turn } from '../transcript-turns'
import {
  agentRow,
  browserRow,
  callOf,
  clock,
  noticeRow,
  reportRow,
  requestRow,
  rotationRow,
  saidRow,
  signInRow,
  spawnRow,
  thoughtRow,
  toolsRow,
  userRow,
} from './transcript-turn-rows.fixture'

const agentTurnsOf = (turns: readonly Turn[]): AgentTurn[] =>
  turns.flatMap((turn) => (turn.kind === ETurnKind.Agent ? [turn] : []))

const BOUNDARIES = [
  { name: 'an operator message', kind: ETurnKind.User, rowOf: userRow, awaits: true },
  { name: 'a message from a session', kind: ETurnKind.AgentSaid, rowOf: saidRow, awaits: true },
  { name: 'a notice', kind: ETurnKind.Notice, rowOf: noticeRow, awaits: true },
  { name: 'a rotation', kind: ETurnKind.Rotation, rowOf: rotationRow, awaits: true },
  { name: 'a report', kind: ETurnKind.Report, rowOf: reportRow, awaits: true },
  { name: 'a sign-in', kind: ETurnKind.SignIn, rowOf: signInRow, awaits: false },
  { name: 'an operator request', kind: ETurnKind.Request, rowOf: requestRow, awaits: false },
] as const

describe.each(BOUNDARIES)('$name between two runs', ({ kind, rowOf, awaits }) => {
  const row: TranscriptRow = rowOf('edge', 10)

  it('is one turn of its own that carries the row and splits the run', () => {
    const turns = turnsOf({
      items: [agentRow('a1', 5), row, agentRow('a2', 20)],
      working: true,
    })

    expect(turns.map((turn) => turn.kind)).toEqual([ETurnKind.Agent, kind, ETurnKind.Agent])
    expect(turns[1] as unknown).toStrictEqual({ kind, id: 'edge', item: row })
    expect(agentTurnsOf(turns).map((turn) => turn.running)).toEqual([false, true])
  })

  it('opens a running turn at the tail only where a reply is due', () => {
    const turns = turnsOf({ items: [agentRow('a1', 5), row], working: true })

    expect(agentTurnsOf(turns).map((turn) => turn.running)).toEqual(
      awaits ? [false, true] : [false],
    )
  })

  it('opens nothing at the tail while the session is idle', () => {
    expect(turnsOf({ items: [row], working: false }).map((turn) => turn.kind)).toEqual([kind])
  })
})

describe('the turn after a boundary', () => {
  it.each(BOUNDARIES.filter(({ kind }) => kind !== ETurnKind.Report))(
    'takes its id and its start from $name',
    ({ rowOf }) => {
      const turns = turnsOf({ items: [rowOf('edge', 10), toolsRow('t1', 20)], working: false })

      expect(turns[1]).toMatchObject({ id: 'turn:edge', segments: [{ startedAt: clock(10) }] })
    },
  )

  it('takes its id and its start from its own first row after a report', () => {
    const turns = turnsOf({
      items: [userRow('u1', 0), reportRow('r1', 10), toolsRow('t1', 20), agentRow('a1', 30)],
      working: false,
    })

    expect(turns[2]).toMatchObject({ id: 'turn:t1', segments: [{ startedAt: clock(20) }, {}] })
  })

  it('has a fixed id while it waits for a first row after a report', () => {
    const turns = turnsOf({ items: [userRow('u1', 0), reportRow('r1', 10)], working: true })

    expect(turns[2] as unknown).toStrictEqual({
      kind: ETurnKind.Agent,
      id: 'turn:working',
      segments: [
        {
          kind: 'work',
          id: 'turn:working:work:start',
          items: [],
          summary: { actions: '', failures: 0, live: null },
          running: true,
        },
      ],
      spawns: [],
      running: true,
    })
  })
})

describe('a run at the tail', () => {
  it('is running while the session works', () => {
    const [turn] = agentTurnsOf(turnsOf({ items: [toolsRow('t1', 5)], working: true }))
    expect(turn?.running).toBe(true)
  })

  it('is not running while the sandbox wakes', () => {
    const turns = turnsOf({ items: [toolsRow('t1', 5)], working: true, waking: true })
    expect(agentTurnsOf(turns).map((turn) => turn.running)).toEqual([false])
  })

  it('is nothing for an empty transcript', () => {
    expect(turnsOf({ items: [], working: true })).toEqual([])
  })
})

describe('sub-agents started in a run', () => {
  it('leave the segments and keep their order on the turn', () => {
    const first = spawnRow('s1', 2)
    const second = spawnRow('s2', 4)
    const work = toolsRow('t1', 3)
    const answer = agentRow('a1', 5)
    const [turn] = agentTurnsOf(
      turnsOf({ items: [userRow('u1', 0), first, work, second, answer], working: false }),
    )

    expect(turn as unknown).toStrictEqual({
      kind: ETurnKind.Agent,
      id: 'turn:u1',
      segments: [
        {
          kind: 'work',
          id: 'turn:u1:work:start',
          items: [work],
          summary: { actions: 'Ran 1 command', failures: 0, live: null },
          running: false,
          startedAt: clock(0),
          endedAt: clock(5),
        },
        { kind: 'message', id: 'a1', item: answer, final: true },
      ],
      spawns: [first, second],
      running: false,
    })
  })

  it('start the turn when no message came before them', () => {
    const items = [spawnRow('s1', 2), toolsRow('t1', 5)]
    const [turn] = agentTurnsOf(turnsOf({ items, working: false }))
    expect(turn).toMatchObject({ id: 'turn:s1', segments: [{ startedAt: clock(2) }] })
  })

  it('make a turn without segments when nothing else ran', () => {
    const [turn] = agentTurnsOf(turnsOf({ items: [spawnRow('s1', 2)], working: false }))
    expect(turn).toMatchObject({ id: 'turn:s1', segments: [], spawns: [{ id: 's1' }] })
  })
})

describe('the instant the last agent turn ended at', () => {
  const endOf = (items: TranscriptRow[]) => lastTurnEndedAt(turnsOf({ items, working: false }))

  it.each([
    ['its message', [toolsRow('t1', 1), agentRow('a1', 9), spawnRow('s1', 3)], 9],
    [
      'its work',
      [spawnRow('s1', 3), toolsRow('t1', 1, [callOf({ id: 'c1', settledAt: clock(9) })])],
      9,
    ],
    ['its browser card', [agentRow('a1', 2), browserRow('b1', 9), spawnRow('s1', 3)], 9],
    ['its sub-agent', [agentRow('a1', 2), spawnRow('s1', 9)], 9],
  ] as const)('is the latest of all it holds: %s', (_name, items, seconds) => {
    expect(endOf([userRow('u1', 0), ...items])).toBe(clock(seconds))
  })

  it('reads the last agent turn, not an earlier one that ended later', () => {
    expect(
      endOf([agentRow('a1', 50), userRow('u1', 0), agentRow('a2', 9), noticeRow('n1', 60)]),
    ).toBe(clock(9))
  })

  it('is unknown when nothing in the turn has a time', () => {
    expect(endOf([thoughtRow('th1'), agentRow('a1')])).toBeUndefined()
  })
})
