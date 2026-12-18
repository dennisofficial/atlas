import { describe, expect, it } from 'bun:test'

import { EAgentStatus } from '@dltech/atlas-core'
import { EShellTone, EWorkAction, type WorkCall } from '@dltech/atlas-client/transcript'
import { EToolKind, EToolState } from '@dltech/atlas-ui/ai/tool'

import { backgroundFeedRunsOf } from '../background-rows'
import { ETranscriptKind, type TranscriptItem } from '../transcript-items'
import type { ToolCallItem } from '../transcript-tools'
import { feedRowsOf, type SpawnFeed } from '../transcript-spawn-feed'
import { turnsOf } from '../transcript-turns'

const at = (second: number): string => new Date(Date.UTC(2026, 11, 11, 10, 0, second)).toISOString()

const NO_SHELLS: SpawnFeed['shells'] = { docked: [], landed: new Map() }

const WORK_COMMAND: WorkCall = {
  action: EWorkAction.Command,
  path: null,
  running: false,
  failed: false,
  live: 'Running ls',
}

const call = (id: string): ToolCallItem => ({
  id,
  kind: EToolKind.Shell,
  state: EToolState.Done,
  label: 'ls',
  work: WORK_COMMAND,
})

const user = (id: string, second: number): TranscriptItem => ({
  kind: ETranscriptKind.User,
  id,
  text: 'go',
  at: at(second),
})

const tools = (id: string, second: number, calls: ToolCallItem[]): TranscriptItem => ({
  kind: ETranscriptKind.Tools,
  id,
  calls,
  at: at(second),
})

const reply = (id: string, second: number): TranscriptItem => ({
  kind: ETranscriptKind.Agent,
  id,
  text: 'done',
  streaming: false,
  at: at(second),
})

describe('a sub-agent card that lands while the transcript is live', () => {
  const AGENT = 'designer-1'

  const landed = {
    kind: ETranscriptKind.Spawn as const,
    id: 'spawn',
    agentId: AGENT,
    agentType: 'designer',
    intent: 'Prototype admin state pages',
    status: EAgentStatus.Finished,
    at: at(1),
    endedAt: at(3),
  }

  const docked = {
    ...landed,
    id: 'spawn-runner',
    agentId: 'runner-1',
    status: EAgentStatus.Running,
    at: at(4),
    endedAt: undefined,
  }

  const items: TranscriptItem[] = [
    user('u1', 0),
    tools('run-a', 1, [call('c1')]),
    reply('started', 2),
    {
      kind: ETranscriptKind.Report,
      id: 'ended',
      agentId: AGENT,
      agentType: 'designer',
      intent: landed.intent,
      elapsed: '2s',
      failed: false,
      ending: true,
      report: 'Prototype ready',
      at: at(3),
    },
    tools('run-b', 4, [call('c2')]),
  ]

  const runs = () => {
    const turns = turnsOf({ items, working: true })
    const rows = feedRowsOf({
      turns,
      feed: {
        docked: [docked],
        landedIds: new Set([AGENT]),
        spawns: [landed, docked],
        shells: NO_SHELLS,
      },
    })
    return backgroundFeedRunsOf({ rows, answers: new Set(['started']), running: true })
  }

  it('pins the card after the reply, then the streaming turn, then the dock', () => {
    const ids = runs().map((run) => run.id)

    expect(ids.slice(0, 3)).toEqual(['u1', 'turn:u1', 'spawn'])
    expect(ids.at(-2)?.startsWith('turn:')).toBe(true)
    expect(ids.at(-2)).not.toBe('turn:u1')
    expect(ids.at(-1)).toBe('spawn-dock')
  })

  it('keeps the streaming turn under the card unfolded', () => {
    const streaming = runs().at(-2)

    expect(streaming?.running).toBe(true)
    expect(streaming?.fold).toBeNull()
  })
})

describe('a background shell that is still running', () => {
  it('docks it below the reply', () => {
    const running = {
      id: 'sh_watch',
      command: 'bun run watch',
      tone: EShellTone.Running,
      at: at(1),
    } as const
    const turns = turnsOf({ items: [user('u1', 0), reply('reply', 2)], working: false })
    const rows = feedRowsOf({
      turns,
      feed: {
        docked: [],
        landedIds: new Set(),
        spawns: [],
        shells: { docked: [running], landed: new Map() },
      },
    })

    expect(rows.at(-1)?.id).toBe('spawn-dock')
  })
})
