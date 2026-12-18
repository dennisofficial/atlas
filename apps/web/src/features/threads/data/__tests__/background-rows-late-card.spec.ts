import { describe, expect, it } from 'bun:test'

import { EAgentStatus } from '@dltech/atlas-core'
import { ECardMemberKind, NO_SHELL_CARDS } from '@dltech/atlas-client/transcript'

import { backgroundFeedRunsOf, foldedRunOf, type BackgroundRun } from '../background-rows'
import type { SpawnItem } from '../transcript-agents'
import { ETranscriptKind, type TranscriptItem } from '../transcript-items'
import { EFeedRow, feedRowsOf } from '../transcript-spawn-feed'
import { turnsOf } from '../transcript-turns'

const at = (minute: number): string => new Date(Date.UTC(2026, 11, 18, 2, minute)).toISOString()

const AGENT = 'designer-1'

const designer: SpawnItem = {
  kind: ETranscriptKind.Spawn,
  id: 'spawn',
  agentId: AGENT,
  agentType: 'designer',
  intent: 'Prototype admin state pages',
  status: EAgentStatus.Finished,
  at: at(44),
  endedAt: at(57),
}

const reply = (id: string, minute: number): TranscriptItem => ({
  kind: ETranscriptKind.Agent,
  id,
  text: id,
  streaming: false,
  at: at(minute),
})

const report = (minute: number): TranscriptItem => ({
  kind: ETranscriptKind.Report,
  id: 'ended',
  agentId: AGENT,
  agentType: 'designer',
  intent: designer.intent,
  elapsed: '13m 31s',
  failed: false,
  ending: true,
  report: 'Prototype ready',
  at: at(minute),
})

const runsOf = (items: TranscriptItem[]): BackgroundRun[] =>
  backgroundFeedRunsOf({
    rows: feedRowsOf({
      turns: turnsOf({ items, working: false }),
      feed: {
        docked: [],
        landedIds: new Set([AGENT]),
        spawns: [designer],
        shells: NO_SHELL_CARDS,
      },
    }),
    answers: new Set(['started', 'summary']),
    running: false,
  })

const membersOf = (run: BackgroundRun | undefined) =>
  (run?.rows ?? []).flatMap((row) => (row.kind === EFeedRow.Spawns ? row.members : []))

describe('a sub-agent that finishes after the turn that started it ended', () => {
  const items: TranscriptItem[] = [
    { kind: ETranscriptKind.User, id: 'ask', text: 'Prototype the states', at: at(43) },
    { ...designer },
    reply('started', 44),
    report(57),
    reply('summary', 58),
  ]

  it('shows its card as its own row between the reply and the turn it woke', () => {
    expect(runsOf(items).map((run) => run.id)).toEqual(['ask', 'turn:ask', 'spawn', 'turn:summary'])
  })

  it('puts the card after the reply that announced it', () => {
    const runs = runsOf(items)
    expect(runs[1]?.rows.map((row) => (row.kind === EFeedRow.Turn ? row.turn.id : row.id))).toEqual(
      ['turn:ask'],
    )
    expect(membersOf(runs[2])).toEqual([{ kind: ECardMemberKind.Agent, item: designer }])
  })

  it('does not fold the card into the turn its ending woke', () => {
    const runs = runsOf(items)

    expect(runs[2]?.fold).toBeNull()
    expect(foldedRunOf(runs[3] as BackgroundRun)).toBeNull()
  })
})

describe('a sub-agent that finishes after the last reply', () => {
  const items: TranscriptItem[] = [
    { kind: ETranscriptKind.User, id: 'ask', text: 'Prototype the states', at: at(43) },
    { ...designer },
    reply('started', 44),
    report(57),
  ]

  it('renders its card below that reply', () => {
    const runs = runsOf(items)

    expect(runs.map((run) => run.id)).toEqual(['ask', 'turn:ask', 'spawn'])
    expect(membersOf(runs.at(-1))).toEqual([{ kind: ECardMemberKind.Agent, item: designer }])
  })
})
