import { describe, expect, it } from 'bun:test'

import { EAgentStatus } from '@dltech/atlas-core'
import { ECardMemberKind, NO_SHELL_CARDS } from '@dltech/atlas-client/transcript'

import { backgroundFeedRunsOf } from '../background-rows'
import type { SpawnItem } from '../transcript-agents'
import { ETranscriptKind, type TranscriptItem } from '../transcript-items'
import { feedRowsOf } from '../transcript-spawn-feed'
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

const items: TranscriptItem[] = [
  { kind: ETranscriptKind.User, id: 'ask', text: 'Prototype the states', at: at(43) },
  { ...designer },
  reply('started', 44),
  {
    kind: ETranscriptKind.Report,
    id: 'ended',
    agentId: AGENT,
    agentType: 'designer',
    intent: designer.intent,
    elapsed: '13m 31s',
    failed: false,
    ending: true,
    report: 'Prototype ready',
    at: at(57),
  },
  reply('summary', 58),
]

const runs = () =>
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

describe('a sub-agent that finishes after the turn that started it ended', () => {
  it('shows its card below the reply of that turn', () => {
    const [ask, started, woken] = runs()
    expect(ask?.cards).toEqual([])
    expect(started?.cards).toEqual([])
    expect(started?.fold).toBeNull()
    expect(woken?.cards).toEqual([{ kind: ECardMemberKind.Agent, item: designer }])
  })

  it('groups the card with the turn its ending woke', () => {
    const woken = runs().at(-1)
    expect(woken?.fold?.answer?.segment.id).toBe('summary')
  })
})
