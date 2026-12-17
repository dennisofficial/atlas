import { act } from 'react'

import { EAgentStatus } from '@dltech/atlas-core'
import { EWorkAction } from '@dltech/atlas-client/transcript'
import { EToolKind, EToolState } from '@dltech/atlas-ui/ai/tool'

import { ENoticeTone, ETranscriptKind, type TranscriptRow } from '../data/transcript-items'
import type { SpawnFeed } from '../data/transcript-spawn-feed'

export const at = (second: number) => `2026-12-17T10:00:${String(second).padStart(2, '0')}.000Z`

export const callAt = (id: string) => ({
  id,
  kind: EToolKind.Shell,
  state: EToolState.Done,
  label: `ran ${id}`,
  work: {
    action: EWorkAction.Command,
    path: null,
    running: false,
    failed: false,
    live: `Running ${id}`,
  },
})

export const spawnOf = (args: { agentId: string; intent: string; endedAt?: string }) => ({
  kind: ETranscriptKind.Spawn as const,
  id: `evt_${args.agentId}`,
  agentId: args.agentId,
  agentType: 'explore',
  intent: args.intent,
  status: EAgentStatus.Finished,
  brief: `Audit ${args.intent}`,
  result: `Found ${args.intent}`,
  at: at(1),
  endedAt: args.endedAt ?? at(4),
})

export const reportOf = (args: { agentId: string; intent: string }) => ({
  kind: ETranscriptKind.Report as const,
  id: `report_${args.agentId}`,
  agentId: args.agentId,
  agentType: 'explore',
  intent: args.intent,
  elapsed: '3s',
  failed: false,
  ending: true as const,
  report: `Found ${args.intent}`,
  at: at(4),
})

export const feedOf = (args: { spawns: ReturnType<typeof spawnOf>[] }): SpawnFeed => ({
  docked: [],
  landedIds: new Set(args.spawns.map((spawn) => spawn.agentId)),
  spawns: args.spawns,
})

export const rowsOf = (args: { answer: string }): TranscriptRow[] => [
  { kind: ETranscriptKind.User, id: 'u1', text: 'audit it', at: at(0) },
  { kind: ETranscriptKind.Tools, id: 'tl1', calls: [callAt('c1')], at: at(1) },
  {
    kind: ETranscriptKind.Agent,
    id: 'a1',
    text: args.answer,
    streaming: false,
    at: at(2),
  },
]

export const runningRows = (): TranscriptRow[] => [
  { kind: ETranscriptKind.User, id: 'u1', text: 'audit it', at: at(0) },
  { kind: ETranscriptKind.Tools, id: 'tl1', calls: [callAt('c1')], at: at(1) },
  {
    kind: ETranscriptKind.Notice,
    id: 'n1',
    title: 'Background shell `ls` completed (exit code 0)',
    body: '',
    tone: ENoticeTone.Ok,
    shellEnded: true,
    at: at(2),
  },
]

export const answeredRows = (): TranscriptRow[] => [
  ...runningRows(),
  {
    kind: ETranscriptKind.Agent,
    id: 'a1',
    text: 'Final answer',
    streaming: false,
    at: at(3),
  },
]

export const openFold = () =>
  act(async () =>
    document.body.querySelector<HTMLButtonElement>('button[data-slot="worked-divider"]')?.click(),
  )

export const foldOpen = () =>
  document.body.querySelector('button[data-slot="worked-divider"]')?.getAttribute('aria-expanded')

export const openWork = () =>
  act(async () =>
    document.body
      .querySelector<HTMLButtonElement>(
        '[data-slot="work-summary"] [data-slot="trace-collapsible-trigger"]',
      )
      ?.click(),
  )

export const follows = (first: string, second: string): boolean => {
  const text = document.body.textContent ?? ''
  return text.indexOf(first) >= 0 && text.indexOf(first) < text.indexOf(second)
}
