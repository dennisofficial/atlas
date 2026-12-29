import { describe, expect, it } from 'bun:test'

import { EAgentStatus, ETurnCause, type RecordEvent } from '@dltech/atlas-core'
import { ECardMemberKind, EShellTone, NO_SHELL_CARDS } from '@dltech/atlas-client/transcript'
import { mintEvents } from '@dltech/atlas-client/stream-fixture'

import type { SpawnItem } from '../transcript-agents'
import { ENoticeTone, ETranscriptKind } from '../transcript-kind'
import { feedRowsOf, spawnFeedOf, type SpawnFeed } from '../transcript-spawn-feed'
import { ETurnKind, ESegmentKind, type Turn } from '../transcript-turns'

const m = (item: SpawnItem) => ({ kind: ECardMemberKind.Agent, item })

const noticeTurnOf = (id: string): Turn => ({
  kind: ETurnKind.Notice,
  id,
  item: { kind: ETranscriptKind.Notice, id, title: 'shell ended', body: '', tone: ENoticeTone.Ok },
})

const spawnOf = (args: {
  agentId: string
  status: EAgentStatus
  at: string
  endedAt?: string
  agentType?: string
  group?: string
}): SpawnItem => ({
  kind: ETranscriptKind.Spawn,
  id: `spawn-${args.agentId}`,
  agentId: args.agentId,
  agentType: args.agentType ?? 'explore',
  intent: `work ${args.agentId}`,
  status: args.status,
  at: args.at,
  ...(args.group === undefined ? {} : { group: args.group }),
  ...(args.endedAt === undefined ? {} : { endedAt: args.endedAt }),
})

const reportTurnOf = (args: {
  agentId: string
  turnId: string
  ending: boolean
  at?: string
}): Turn => ({
  kind: ETurnKind.Report,
  id: args.turnId,
  item: {
    kind: ETranscriptKind.Report,
    id: args.turnId,
    agentId: args.agentId,
    agentType: 'explore',
    intent: `work ${args.agentId}`,
    elapsed: '5s',
    failed: false,
    ...(args.ending ? { ending: true as const } : {}),
    report: 'done',
    ...(args.at === undefined ? {} : { at: args.at }),
  },
})

const turnOf = (id: string): Turn => ({
  kind: ETurnKind.Agent,
  id,
  segments: [],
  spawns: [],
  running: false,
})

const turnAt = (id: string, at: string): Turn => ({
  kind: ETurnKind.Agent,
  id,
  segments: [
    {
      kind: ESegmentKind.Message,
      id: `${id}:message`,
      item: {
        kind: ETranscriptKind.Agent,
        id: `${id}:said`,
        text: 'working',
        streaming: false,
        at,
      },
      final: true,
    },
  ],
  spawns: [],
  running: false,
})

const feedOf = (args: {
  spawns: SpawnItem[]
  docked: SpawnItem[]
  landed: string[]
}): SpawnFeed => ({
  docked: args.docked,
  landedIds: new Set(args.landed),
  spawns: args.spawns,
  shells: NO_SHELL_CARDS,
})

const landedSpawn = spawnOf({
  agentId: 'a',
  status: EAgentStatus.Finished,
  at: '2026-12-11T10:00:00.000Z',
  endedAt: '2026-12-11T10:05:00.000Z',
})

const runningSpawn = spawnOf({
  agentId: 'b',
  status: EAgentStatus.Running,
  at: '2026-12-11T10:07:00.000Z',
})

describe('feedRowsOf', () => {
  it('replaces a landed ending report with its spawn row in place', () => {
    const rows = feedRowsOf({
      turns: [
        turnOf('t1'),
        reportTurnOf({ agentId: 'a', turnId: 'r1', ending: true }),
        turnOf('t2'),
      ],
      feed: feedOf({ spawns: [landedSpawn], docked: [], landed: ['a'] }),
    })

    expect(rows.map((row) => row.kind)).toEqual(['turn', 'spawns', 'turn'])
    expect(rows[1]).toMatchObject({ id: landedSpawn.id, members: [m(landedSpawn)] })
  })

  it('inserts a landed sub-agent whose unrelayed ending left no report row', () => {
    const rows = feedRowsOf({
      turns: [turnAt('t1', '2026-12-11T10:00:00.000Z'), turnAt('t2', '2026-12-11T10:10:00.000Z')],
      feed: feedOf({ spawns: [landedSpawn], docked: [], landed: ['a'] }),
    })

    expect(rows.map((row) => row.kind)).toEqual(['turn', 'spawns', 'turn'])
    expect(rows[1]).toMatchObject({ id: landedSpawn.id, members: [m(landedSpawn)] })
  })

  it('inserts a landed sub-agent whose ending carried empty prose', () => {
    const silent = spawnOf({
      agentId: 'a',
      status: EAgentStatus.Finished,
      at: '2026-12-11T10:00:00.000Z',
      endedAt: '2026-12-11T10:05:00.000Z',
    })
    const rows = feedRowsOf({
      turns: [turnAt('t1', '2026-12-11T10:00:00.000Z'), turnAt('t2', '2026-12-11T10:10:00.000Z')],
      feed: feedOf({ spawns: [silent], docked: [], landed: ['a'] }),
    })

    expect(rows.map((row) => row.kind)).toEqual(['turn', 'spawns', 'turn'])
    expect(rows[1]).toMatchObject({ members: [m(silent)] })
  })

  it('inserts a landed stopped sub-agent that reported no ending row', () => {
    const stopped = spawnOf({
      agentId: 'a',
      status: EAgentStatus.Stopped,
      at: '2026-12-11T10:00:00.000Z',
      endedAt: '2026-12-11T10:05:00.000Z',
    })
    const rows = feedRowsOf({
      turns: [turnAt('t1', '2026-12-11T10:00:00.000Z'), turnAt('t2', '2026-12-11T10:10:00.000Z')],
      feed: feedOf({ spawns: [stopped], docked: [], landed: ['a'] }),
    })

    expect(rows.map((row) => row.kind)).toEqual(['turn', 'spawns', 'turn'])
    expect(rows[1]).toMatchObject({ members: [m(stopped)] })
  })

  it('absorbs the ending report of a docked sub-agent', () => {
    const rows = feedRowsOf({
      turns: [turnOf('t1'), reportTurnOf({ agentId: 'a', turnId: 'r1', ending: true })],
      feed: feedOf({ spawns: [landedSpawn], docked: [landedSpawn], landed: [] }),
    })

    expect(rows.map((row) => row.id)).toEqual(['t1', 'spawn-dock'])
  })

  it('keeps a mid-run report of a running sub-agent', () => {
    const rows = feedRowsOf({
      turns: [reportTurnOf({ agentId: 'b', turnId: 'r1', ending: false })],
      feed: feedOf({ spawns: [runningSpawn], docked: [runningSpawn], landed: [] }),
    })

    expect(rows.map((row) => row.kind)).toEqual(['turn', 'spawns'])
    expect(rows[0]).toMatchObject({ id: 'r1' })
  })

  it('keeps a report of an agent the feed does not know, such as a teammate', () => {
    const rows = feedRowsOf({
      turns: [reportTurnOf({ agentId: 'a', turnId: 'r1', ending: true })],
      feed: feedOf({ spawns: [], docked: [], landed: [] }),
    })

    expect(rows.map((row) => row.kind)).toEqual(['turn'])
  })

  it('groups landed rows released in one notice from the same spawn step', () => {
    const first = spawnOf({
      agentId: 'a',
      status: EAgentStatus.Finished,
      at: '2026-12-11T10:00:00.000Z',
      endedAt: '2026-12-11T10:05:00.000Z',
      group: 'step-1',
    })
    const second = spawnOf({
      agentId: 'c',
      status: EAgentStatus.Failed,
      at: '2026-12-11T10:00:01.000Z',
      endedAt: '2026-12-11T10:06:00.000Z',
      group: 'step-1',
    })
    const rows = feedRowsOf({
      turns: [
        reportTurnOf({ agentId: 'a', turnId: 'r1', ending: true }),
        reportTurnOf({ agentId: 'c', turnId: 'r2', ending: true }),
      ],
      feed: feedOf({ spawns: [first, second], docked: [], landed: ['a', 'c'] }),
    })

    expect(rows).toEqual([{ kind: 'spawns', id: first.id, members: [m(first), m(second)] }])
  })

  it('merges adjacent cards of one spawn step into one card', () => {
    const held = spawnOf({
      agentId: 'a',
      status: EAgentStatus.Finished,
      at: '2026-12-11T10:00:00.000Z',
      endedAt: '2026-12-11T10:05:00.000Z',
      group: 'step-1',
    })
    const release = spawnOf({
      agentId: 'c',
      status: EAgentStatus.Finished,
      at: '2026-12-11T10:00:01.000Z',
      endedAt: '2026-12-11T10:09:00.000Z',
      group: 'step-1',
    })
    const rows = feedRowsOf({
      turns: [
        turnOf('t1'),
        reportTurnOf({ agentId: 'a', turnId: 'r1', ending: true, at: '2026-12-11T10:05:00.000Z' }),
        reportTurnOf({ agentId: 'c', turnId: 'r2', ending: true, at: '2026-12-11T10:09:00.000Z' }),
      ],
      feed: feedOf({ spawns: [held, release], docked: [], landed: ['a', 'c'] }),
    })

    expect(rows).toEqual([
      { kind: 'turn', id: 't1', turn: turnOf('t1') },
      { kind: 'spawns', id: held.id, members: [m(held), m(release)] },
    ])
  })

  it('lands a held fleet member at its own end, before anything that came after it', () => {
    const held = spawnOf({
      agentId: 'a',
      status: EAgentStatus.Finished,
      at: '2026-12-11T10:00:00.000Z',
      endedAt: '2026-12-11T10:05:00.000Z',
      group: 'step-1',
    })
    const sibling = spawnOf({
      agentId: 'c',
      status: EAgentStatus.Finished,
      at: '2026-12-11T10:00:01.000Z',
      endedAt: '2026-12-11T10:09:00.000Z',
      group: 'step-1',
    })
    const rows = feedRowsOf({
      turns: [
        turnOf('t1'),
        reportTurnOf({ agentId: 'a', turnId: 'r1', ending: true, at: '2026-12-11T10:05:00.000Z' }),
        turnAt('t2', '2026-12-11T10:07:00.000Z'),
        reportTurnOf({ agentId: 'c', turnId: 'r2', ending: true, at: '2026-12-11T10:09:00.000Z' }),
      ],
      feed: feedOf({ spawns: [held, sibling], docked: [], landed: ['a', 'c'] }),
    })

    expect(rows.map((row) => row.kind)).toEqual(['turn', 'spawns', 'turn', 'spawns'])
    expect(rows[1]).toMatchObject({ members: [m(held)] })
    expect(rows[3]).toMatchObject({ members: [m(sibling)] })
  })

  it('merges sub-agents of separate spawn steps that were stopped together', () => {
    const first = spawnOf({
      agentId: 'a',
      status: EAgentStatus.Stopped,
      at: '2026-12-11T10:15:00.000Z',
      endedAt: '2026-12-11T11:20:00.000Z',
      group: 'step-2',
    })
    const second = spawnOf({
      agentId: 'c',
      status: EAgentStatus.Stopped,
      at: '2026-12-11T10:00:00.000Z',
      endedAt: '2026-12-11T11:20:00.055Z',
      group: 'step-1',
    })
    const rows = feedRowsOf({
      turns: [turnAt('t1', '2026-12-11T11:19:00.000Z'), turnAt('t2', '2026-12-11T11:21:00.000Z')],
      feed: feedOf({ spawns: [second, first], docked: [], landed: ['a', 'c'] }),
    })

    expect(rows.map((row) => row.id)).toEqual(['t1', first.id, 't2'])
    expect(rows[1]).toEqual({ kind: 'spawns', id: first.id, members: [m(first), m(second)] })
  })

  it('merges a failed shell that ended right after a sub-agent into its card', () => {
    const shell = {
      id: 'sh_build',
      command: 'bun run build',
      tone: EShellTone.Failed,
      at: '2026-12-11T10:00:00.000Z',
      endedAt: '2026-12-11T10:06:00.000Z',
    } as const
    const rows = feedRowsOf({
      turns: [
        reportTurnOf({ agentId: 'a', turnId: 'r1', ending: true }),
        noticeTurnOf('evt_shell'),
      ],
      feed: {
        ...feedOf({ spawns: [landedSpawn], docked: [], landed: ['a'] }),
        shells: { docked: [], landed: new Map([['evt_shell', shell]]) },
      },
    })

    expect(rows).toEqual([
      {
        kind: 'spawns',
        id: landedSpawn.id,
        members: [m(landedSpawn), { kind: ECardMemberKind.Shell, item: shell }],
      },
    ])
  })

  it('lands a card in the latest turn at its notice, ahead of the reply that follows', () => {
    const rows = feedRowsOf({
      turns: [
        turnAt('t1', '2026-12-11T10:00:00.000Z'),
        reportTurnOf({
          agentId: 'a',
          turnId: 'r1',
          ending: true,
          at: '2026-12-11T10:05:00.000Z',
        }),
        turnAt('t2', '2026-12-11T10:10:00.000Z'),
      ],
      feed: feedOf({ spawns: [landedSpawn], docked: [], landed: ['a'] }),
    })

    expect(rows.map((row) => row.id)).toEqual(['t1', landedSpawn.id, 't2'])
  })

  it('puts the dock last even after a landed row', () => {
    const rows = feedRowsOf({
      turns: [reportTurnOf({ agentId: 'a', turnId: 'r1', ending: true })],
      feed: feedOf({ spawns: [landedSpawn, runningSpawn], docked: [runningSpawn], landed: ['a'] }),
    })

    expect(rows.map((row) => row.id)).toEqual([landedSpawn.id, 'spawn-dock'])
  })

  it('draws no dock for an empty feed', () => {
    expect(
      feedRowsOf({ turns: [turnOf('t1')], feed: feedOf({ spawns: [], docked: [], landed: [] }) }),
    ).toEqual([{ kind: 'turn', id: 't1', turn: turnOf('t1') }])
  })

  it('replaces a failed background shell ending notice with the shell card', () => {
    const shell = {
      id: 'sh_build',
      command: 'bun run build',
      tone: EShellTone.Failed,
      at: '2026-12-11T10:00:00.000Z',
      endedAt: '2026-12-11T10:05:00.000Z',
    } as const
    const rows = feedRowsOf({
      turns: [turnOf('t1'), noticeTurnOf('evt_shell')],
      feed: {
        docked: [],
        landedIds: new Set(),
        spawns: [],
        shells: { docked: [], landed: new Map([['evt_shell', shell]]) },
      },
    })

    expect(rows.map((row) => row.kind)).toEqual(['turn', 'spawns'])
    expect(rows[1]).toEqual({
      kind: 'spawns',
      id: 'sh_build',
      members: [{ kind: ECardMemberKind.Shell, item: shell }],
    })
  })

  it('puts a running background shell in the dock card beside a running sub-agent', () => {
    const shell = {
      id: 'sh_watch',
      command: 'bun run watch',
      tone: EShellTone.Running,
      at: '2026-12-11T10:08:00.000Z',
    } as const
    const rows = feedRowsOf({
      turns: [turnOf('t1')],
      feed: {
        docked: [runningSpawn],
        landedIds: new Set(),
        spawns: [runningSpawn],
        shells: { docked: [shell], landed: new Map() },
      },
    })

    expect(rows.map((row) => row.id)).toEqual(['t1', 'spawn-dock'])
    expect(rows[1]).toMatchObject({
      members: [
        { kind: ECardMemberKind.Agent, item: runningSpawn },
        { kind: ECardMemberKind.Shell, item: shell },
      ],
    })
  })

  it('lands a restarted sub-agent once, at its current ending, keeping the earlier ending as a turn', () => {
    const restarted = spawnOf({
      agentId: 'a',
      status: EAgentStatus.Finished,
      at: '2026-12-11T09:55:00.000Z',
      endedAt: '2026-12-11T10:20:00.000Z',
    })
    const rows = feedRowsOf({
      turns: [
        turnAt('t1', '2026-12-11T10:00:00.000Z'),
        reportTurnOf({ agentId: 'a', turnId: 'r1', ending: true, at: '2026-12-11T10:05:00.000Z' }),
        turnAt('t2', '2026-12-11T10:10:00.000Z'),
        reportTurnOf({ agentId: 'a', turnId: 'r2', ending: true, at: '2026-12-11T10:20:00.000Z' }),
        turnAt('t3', '2026-12-11T10:30:00.000Z'),
      ],
      feed: feedOf({ spawns: [restarted], docked: [], landed: ['a'] }),
    })

    expect(rows.filter((row) => row.kind === 'spawns')).toEqual([
      { kind: 'spawns', id: restarted.id, members: [m(restarted)] },
    ])
    expect(rows.map((row) => row.id)).toEqual(['t1', 'r1', 't2', restarted.id, 't3'])
  })

  it('drops a delivery copy of the current ending instead of drawing a second row', () => {
    const landed = spawnOf({
      agentId: 'a',
      status: EAgentStatus.Finished,
      at: '2026-12-11T10:00:00.000Z',
      endedAt: '2026-12-11T10:20:00.000Z',
    })
    const rows = feedRowsOf({
      turns: [
        turnAt('t1', '2026-12-11T10:00:00.000Z'),
        reportTurnOf({ agentId: 'a', turnId: 'r1', ending: true, at: '2026-12-11T10:20:00.000Z' }),
        reportTurnOf({
          agentId: 'a',
          turnId: 'r-delivered',
          ending: true,
          at: '2026-12-11T10:25:00.000Z',
        }),
      ],
      feed: feedOf({ spawns: [landed], docked: [], landed: ['a'] }),
    })

    expect(rows.map((row) => row.id)).toEqual(['t1', landed.id])
  })
})

const eventsOf = (): RecordEvent[] =>
  mintEvents({
    bodies: [
      { type: 'turn-started', turnId: 't1', cause: ETurnCause.Input },
      { type: 'turn-ended', turnId: 't1', cause: ETurnCause.Report },
    ],
  })

describe('spawnFeedOf', () => {
  it('docks a sub-agent that still runs', () => {
    const feed = spawnFeedOf({ spawns: [runningSpawn], events: eventsOf() })

    expect(feed.docked.map((spawn) => spawn.agentId)).toEqual(['b'])
    expect(feed.landedIds.size).toBe(0)
  })

  it('docks a running background shell and leaves a clean ending out of both lists', () => {
    const events = mintEvents({
      bodies: [
        { type: 'background-shell-started', shellId: 'sh_watch', command: 'bun run watch' },
        { type: 'background-shell-started', shellId: 'sh_build', command: 'bun run build' },
        {
          type: 'background-shell-ended',
          shellId: 'sh_build',
          command: 'bun run build',
          status: 'exited',
          exitCode: 0,
          output: '',
          droppedCharacters: 0,
          remainingCharacters: 0,
        },
      ],
    })
    const feed = spawnFeedOf({ spawns: [], events })

    expect(feed.shells?.docked.map((item) => item.command)).toEqual(['bun run watch'])
    expect(feed.shells?.landed.size).toBe(0)
  })

  it('leaves teammates out of the feed', () => {
    const teammate = spawnOf({
      agentId: 'mate',
      status: EAgentStatus.Running,
      at: '2026-12-11T10:07:00.000Z',
      agentType: 'teammate',
    })
    const feed = spawnFeedOf({ spawns: [teammate], events: eventsOf() })

    expect(feed.spawns).toEqual([])
    expect(feed.docked).toEqual([])
  })
})
