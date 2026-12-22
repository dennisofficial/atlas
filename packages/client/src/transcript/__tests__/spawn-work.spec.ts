import { describe, expect, it } from 'bun:test'

import { EAgentStatus, recordEventSchema, type Event } from '@dltech/atlas-core'

import { agentMembersOf, cardSummaryOf, ECardMemberKind, EShellTone } from '../shell-cards'
import { coveredMsOf, workRunStartOf } from '../spawn-work'
import { spawnElapsedOf, spawnItemsOf, type SpawnItem } from '../spawns'

const AGENT = 'thr_child'

const atOf = (second: number): string => `2026-10-22T10:00:${String(second).padStart(2, '0')}.000Z`

const eventOf = (args: { seq: number; body: Record<string, unknown> }): Event =>
  recordEventSchema.parse({
    id: `evt_${args.seq}`,
    seq: args.seq,
    threadId: 'thr_main',
    runId: 'run_1',
    depth: 0,
    at: atOf(args.seq),
    epoch: 0,
    prevHash: '0'.repeat(64),
    ...args.body,
  }) as Event

const identity = { agentId: AGENT, agentType: 'builder', intent: 'build the app' }

const spawned = (seq: number) =>
  eventOf({ seq, body: { type: 'agent-spawned', ...identity, mode: 'fresh' } })

const ended = (seq: number) =>
  eventOf({
    seq,
    body: {
      type: 'agent-ended',
      ...identity,
      status: EAgentStatus.Finished,
      prose: 'Done',
      turns: 1,
      toolCalls: 1,
    },
  })

const restarted = (args: { seq: number; via: string }) =>
  eventOf({ seq: args.seq, body: { type: 'agent-restarted', ...identity, via: args.via } })

const onlyItem = (events: Event[]): SpawnItem => {
  const [item] = spawnItemsOf({ events })
  if (item === undefined) throw new Error('expected a spawn')
  return item
}

describe('the clock of a reused sub-agent', () => {
  it('records one work span per run', () => {
    const item = onlyItem([spawned(3), ended(5), restarted({ seq: 40, via: 'message' }), ended(43)])

    expect(item.spans).toEqual([
      { startedAt: atOf(3), endedAt: atOf(5) },
      { startedAt: atOf(40), endedAt: atOf(43) },
    ])
    expect(spawnElapsedOf({ item, now: Date.parse(atOf(59)) })).toBe('5s')
  })

  it('leaves the idle time between runs out of a running clock', () => {
    const item = onlyItem([spawned(3), ended(5), restarted({ seq: 40, via: 'message' })])

    expect(spawnElapsedOf({ item, now: Date.parse(atOf(50)) })).toBe('12s')
  })

  it('keeps one span when a host resumes a sub-agent that never ended', () => {
    const item = onlyItem([spawned(3), restarted({ seq: 6, via: 'wake' }), ended(10)])

    expect(item.spans).toEqual([{ startedAt: atOf(3), endedAt: atOf(10) }])
    expect(spawnElapsedOf({ item, now: Date.parse(atOf(59)) })).toBe('7s')
  })

  it('gives the card header the worked time of its only member', () => {
    const item = onlyItem([spawned(3), ended(5), restarted({ seq: 40, via: 'message' })])

    const summary = cardSummaryOf({ members: agentMembersOf([item]), now: Date.parse(atOf(50)) })

    expect(summary.spanMs).toBe(12_000)
  })

  it('counts time once where a reused sub-agent and a shell overlap', () => {
    const item = onlyItem([spawned(3), ended(5), restarted({ seq: 40, via: 'message' })])
    const shell = {
      id: 'sh_1',
      command: 'bun run watch',
      tone: EShellTone.Running,
      at: atOf(45),
    }

    const summary = cardSummaryOf({
      members: [
        { kind: ECardMemberKind.Agent, item },
        { kind: ECardMemberKind.Shell, item: shell },
      ],
      now: Date.parse(atOf(50)),
    })

    expect(summary.spanMs).toBe(12_000)
  })
})

describe('workRunStartOf', () => {
  const spans = [
    { startedAt: atOf(3), endedAt: atOf(5) },
    { startedAt: atOf(40), endedAt: atOf(43) },
  ]

  it('finds the start of the run a report belongs to', () => {
    expect(workRunStartOf({ spans, at: atOf(43) })).toBe(atOf(40))
    expect(workRunStartOf({ spans, at: atOf(5) })).toBe(atOf(3))
  })

  it('finds nothing before the first run', () => {
    expect(workRunStartOf({ spans, at: atOf(1) })).toBeUndefined()
  })
})

describe('coveredMsOf', () => {
  it('merges overlapping intervals and skips the gaps', () => {
    expect(
      coveredMsOf([
        { start: 0, end: 10 },
        { start: 5, end: 20 },
        { start: 30, end: 35 },
      ]),
    ).toBe(25)
  })

  it('is zero without intervals', () => {
    expect(coveredMsOf([])).toBe(0)
  })
})
