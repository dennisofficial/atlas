import { describe, expect, it } from 'bun:test'

import {
  EAgentStatus,
  EShellStatus,
  pendingInputsOf,
  recordEventSchema,
  type Event,
  type RecordEvent,
} from '@dltech/atlas-core'

import { agentOf } from '../agent-status'
import { cardedInboxIdsOf } from '../inbox-endings'
import { agentMembersOf, cardSummaryOf, EShellTone, shellCardsOf } from '../shell-cards'
import { spawnDockOf } from '../spawn-dock'
import { spawnDetailOf } from '../spawn-rows'
import { spawnElapsedOf, spawnItemsOf } from '../spawns'

const at = (seconds: number): string =>
  new Date(Date.parse('2026-12-31T16:20:00.000Z') + seconds * 1000).toISOString()

const eventOf = (args: {
  seq: number
  seconds: number
  body: Record<string, unknown>
}): RecordEvent =>
  recordEventSchema.parse({
    id: `evt_${args.seq}`,
    seq: args.seq,
    threadId: 'thr_main',
    runId: 'run_1',
    depth: 0,
    at: at(args.seconds),
    epoch: 0,
    prevHash: '0'.repeat(64),
    ...args.body,
  }) as RecordEvent

const spawned = (args: { seq: number; seconds: number; agentId: string; agentType?: string }) =>
  eventOf({
    ...args,
    body: {
      type: 'agent-spawned',
      agentId: args.agentId,
      agentType: args.agentType ?? 'reviewer',
      intent: 'review the import',
      mode: 'fresh',
    },
  })

const endingOf = (args: { agentId: string; extra?: Record<string, unknown> | undefined }) => ({
  type: 'agent-ended',
  agentId: args.agentId,
  agentType: 'reviewer',
  intent: 'review the import',
  status: EAgentStatus.Finished,
  prose: 'Found 3 issues',
  turns: 2,
  toolCalls: 5,
  ...args.extra,
})

const posted = (args: {
  seq: number
  seconds: number
  inboxId: number
  event: Record<string, unknown>
}) =>
  eventOf({
    ...args,
    body: {
      type: 'input-posted',
      inboxId: args.inboxId,
      kind: 'event',
      postedAt: at(args.seconds),
      event: args.event,
    },
  })

const consumed = (args: { seq: number; seconds: number; inboxId: number }) =>
  eventOf({ ...args, body: { type: 'input-consumed', inboxId: args.inboxId } })

const restarted = (args: { seq: number; seconds: number; agentId: string }) =>
  eventOf({
    ...args,
    body: {
      type: 'agent-restarted',
      agentId: args.agentId,
      agentType: 'reviewer',
      intent: 'review the import',
      via: 'message',
    },
  })

const itemsOf = (record: readonly RecordEvent[]) =>
  spawnItemsOf({
    events: record as readonly Event[],
    inbox: { pending: pendingInputsOf(record), events: record },
  })

const LATER = Date.parse(at(327))

const waiting = [
  spawned({ seq: 1, seconds: 0, agentId: 'a' }),
  spawned({ seq: 2, seconds: 0, agentId: 'b' }),
  posted({ seq: 3, seconds: 243, inboxId: 7, event: endingOf({ agentId: 'a' }) }),
]

const read = [
  ...waiting,
  eventOf({ seq: 4, seconds: 320, body: endingOf({ agentId: 'a' }) }),
  consumed({ seq: 5, seconds: 320, inboxId: 7 }),
]

describe('a sub-agent ending the parent has not read yet', () => {
  it('settles its row with its result and the time it took', () => {
    const [item] = itemsOf(waiting)
    if (item === undefined) throw new Error('expected an item')
    expect(item.status).toBe(EAgentStatus.Finished)
    expect(spawnDetailOf(item)?.text).toBe('Found 3 issues')
    expect(spawnElapsedOf({ item, now: LATER })).toBe('4m 3s')
  })

  it('stays in the dock beside the members that still run', () => {
    const items = itemsOf(waiting)
    const dock = spawnDockOf({ items })
    expect(dock.docked.map((item) => item.agentId)).toEqual(['a', 'b'])
    expect(dock.landedIds.size).toBe(0)
    expect(cardSummaryOf({ members: agentMembersOf(items), now: LATER }).counts).toBe(
      '1 running, 1 done',
    )
  })

  it('names its queued row, so a surface does not show the ending twice', () => {
    const dock = spawnDockOf({ items: itemsOf(waiting) })
    expect([...cardedInboxIdsOf({ agents: dock.docked, shells: [] })]).toEqual([7])
  })

  it('lands once the parent reads it, with the same elapsed time', () => {
    const items = itemsOf(read)
    const dock = spawnDockOf({ items })
    expect([...dock.landedIds]).toEqual(['a'])
    expect(cardedInboxIdsOf({ agents: dock.docked, shells: [] }).size).toBe(0)
    const [item] = items
    if (item === undefined) throw new Error('expected an item')
    expect(spawnElapsedOf({ item, now: LATER })).toBe('4m 3s')
    expect(item.endedAt).toBe(at(320))
  })

  it('shows a failure and its cause', () => {
    const [item] = itemsOf([
      spawned({ seq: 1, seconds: 0, agentId: 'a' }),
      posted({
        seq: 2,
        seconds: 9,
        inboxId: 7,
        event: endingOf({
          agentId: 'a',
          extra: { status: EAgentStatus.Failed, failureCause: 'provider returned 402' },
        }),
      }),
    ])
    expect(item?.status).toBe(EAgentStatus.Failed)
    expect(item?.errorText).toBe('provider returned 402')
  })

  it('keeps an agent that restarted after its ending running, with its queued row', () => {
    const [item] = itemsOf([...waiting, restarted({ seq: 4, seconds: 250, agentId: 'a' })])
    expect(item?.status).toBe(EAgentStatus.Running)
    expect(item?.queuedInboxId).toBeUndefined()
  })

  it('leaves the queued row of a teammate, which has no card in the dock', () => {
    const dock = spawnDockOf({
      items: itemsOf([
        spawned({ seq: 1, seconds: 0, agentId: 'mate', agentType: 'teammate' }),
        posted({ seq: 2, seconds: 9, inboxId: 7, event: endingOf({ agentId: 'mate' }) }),
      ]),
    })
    expect(cardedInboxIdsOf({ agents: dock.docked, shells: [] }).size).toBe(0)
  })

  it('stops the agent screen from reading as running', () => {
    expect(agentOf({ events: waiting, agentId: 'a' })?.running).toBe(false)
    expect(agentOf({ events: waiting, agentId: 'b' })?.running).toBe(true)
  })
})

describe('a shell ending the parent has not read yet', () => {
  const started = eventOf({
    seq: 1,
    seconds: 0,
    body: { type: 'background-shell-started', shellId: 's1', command: 'bun test' },
  })
  const shellEnding = (exitCode: number) => ({
    type: 'background-shell-ended',
    shellId: 's1',
    command: 'bun test',
    status: EShellStatus.Exited,
    exitCode,
    output: '',
    droppedCharacters: 0,
    remainingCharacters: 0,
  })
  const cardsOf = (record: readonly RecordEvent[]) =>
    shellCardsOf({ events: record, pending: pendingInputsOf(record) })

  it.each([
    [0, EShellTone.Done],
    [1, EShellTone.Failed],
  ])('settles its docked row for exit code %p', (exitCode, tone) => {
    const { docked, landed } = cardsOf([
      started,
      posted({ seq: 2, seconds: 12, inboxId: 8, event: shellEnding(exitCode) }),
    ])
    expect(docked).toMatchObject([{ command: 'bun test', tone, endedAt: at(12) }])
    expect(landed.size).toBe(0)
    expect([...cardedInboxIdsOf({ agents: [], shells: docked })]).toEqual([8])
  })

  it('leaves the dock once read, and a failure keeps the time it took', () => {
    const { docked, landed } = cardsOf([
      started,
      posted({ seq: 2, seconds: 12, inboxId: 8, event: shellEnding(1) }),
      eventOf({ seq: 3, seconds: 90, body: shellEnding(1) }),
      consumed({ seq: 4, seconds: 90, inboxId: 8 }),
    ])
    expect(docked).toEqual([])
    expect(landed.get('evt_3')?.endedAt).toBe(at(12))
  })
})
