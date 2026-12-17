import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'
import { act } from 'react'

import { EAgentStatus } from '@dltech/atlas-core'
import { EWorkAction } from '@dltech/atlas-client/transcript'
import { EToolKind, EToolState } from '@dltech/atlas-ui/ai/tool'

import { ETranscriptKind, type TranscriptRow } from '../data/transcript-items'
import type { SpawnFeed } from '../data/transcript-spawn-feed'
import { mountWith } from './transcript-mount'
import { installVirtuaViewport } from './virtua-viewport'

let restoreViewport = () => {}

beforeAll(() => {
  registerDom()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  restoreViewport = installVirtuaViewport()
})

afterAll(async () => {
  restoreViewport()
  await unregisterDom()
})

afterEach(() => {
  document.body.innerHTML = ''
})

const at = (second: number) => `2026-12-17T10:00:${String(second).padStart(2, '0')}.000Z`

const callAt = (id: string) => ({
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

const spawnOf = (args: { agentId: string; intent: string; endedAt?: string }) => ({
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

const reportOf = (args: { agentId: string; intent: string }) => ({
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

const feedOf = (args: { spawns: ReturnType<typeof spawnOf>[] }): SpawnFeed => ({
  docked: [],
  landedIds: new Set(args.spawns.map((spawn) => spawn.agentId)),
  spawns: args.spawns,
})

const rowsOf = (args: { answer: string }): TranscriptRow[] => [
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

const openFold = () =>
  act(async () =>
    document.body.querySelector<HTMLButtonElement>('button[data-slot="worked-divider"]')?.click(),
  )

const follows = (first: string, second: string): boolean => {
  const text = document.body.textContent ?? ''
  return text.indexOf(first) >= 0 && text.indexOf(first) < text.indexOf(second)
}

describe('background work consolidation', () => {
  it('puts one aggregate card above the final answer and folds the work before it', async () => {
    const spawn = spawnOf({ agentId: 'thr_child', intent: 'vault audit' })
    await mountWith({
      rewind: null,
      rows: rowsOf({ answer: 'Final answer' }),
      answers: new Set(['a1']),
      spawns: feedOf({ spawns: [spawn] }),
    })

    expect(follows('Worked for', 'vault audit')).toBe(true)
    expect(follows('vault audit', 'Final answer')).toBe(true)
    expect(document.querySelectorAll('[id="agent-spawn-thr_child"]')).toHaveLength(1)
  })

  it('restores the original order, including a card that landed after the answer', async () => {
    const spawn = spawnOf({ agentId: 'thr_child', intent: 'vault audit' })
    await mountWith({
      rewind: null,
      rows: rowsOf({ answer: 'Final answer' }),
      answers: new Set(['a1']),
      spawns: feedOf({ spawns: [spawn] }),
    })

    await openFold()

    expect(follows('Final answer', 'vault audit')).toBe(true)
    expect(document.getElementById('agent-spawn-thr_child')).not.toBeNull()
    expect(document.querySelectorAll('[id="agent-spawn-thr_child"]')).toHaveLength(1)
  })

  it('consumes a landed report into the card instead of drawing it again', async () => {
    const spawn = spawnOf({ agentId: 'thr_child', intent: 'vault audit' })
    await mountWith({
      rewind: null,
      rows: [
        ...rowsOf({ answer: 'Final answer' }),
        reportOf({ agentId: 'thr_child', intent: 'vault audit' }),
      ],
      answers: new Set(['a1']),
      spawns: feedOf({ spawns: [spawn] }),
    })

    expect(document.querySelectorAll('[id="agent-spawn-thr_child"]')).toHaveLength(1)
    expect(document.body.textContent).not.toContain('reported')
  })

  it('keeps one working summary with the settled cards grouped under it', async () => {
    const first = spawnOf({ agentId: 'thr_child', intent: 'vault audit' })
    const second = { ...spawnOf({ agentId: 'thr_other', intent: 'token audit' }), at: at(2) }
    await mountWith({
      rewind: null,
      working: true,
      rows: [
        { kind: ETranscriptKind.User, id: 'u1', text: 'audit it', at: at(0) },
        { kind: ETranscriptKind.Tools, id: 'tl1', calls: [callAt('c1')], at: at(1) },
      ],
      answers: new Set(),
      spawns: feedOf({ spawns: [first, second] }),
    })

    expect(document.body.querySelectorAll('button[data-slot="worked-divider"]')).toHaveLength(1)
    expect(document.body.textContent).toContain('Working')
    expect(follows('Working', 'vault audit')).toBe(true)
    expect(follows('Working', 'token audit')).toBe(true)
    expect(document.getElementById('agent-spawn-thr_child')).not.toBeNull()
    expect(document.getElementById('agent-spawn-thr_other')).not.toBeNull()
  })

  it('expands a live run back to its original rows', async () => {
    const spawn = spawnOf({ agentId: 'thr_child', intent: 'vault audit' })
    await mountWith({
      rewind: null,
      working: true,
      rows: [
        { kind: ETranscriptKind.User, id: 'u1', text: 'audit it', at: at(0) },
        { kind: ETranscriptKind.Tools, id: 'tl1', calls: [callAt('c1')], at: at(1) },
      ],
      answers: new Set(),
      spawns: feedOf({ spawns: [spawn] }),
    })

    await openFold()

    expect(document.body.textContent).toContain('ran c1')
    expect(document.body.querySelectorAll('[id="agent-spawn-thr_child"]')).toHaveLength(1)
  })

  it('puts the aggregate card before a reply when the run has no work of its own', async () => {
    const spawn = spawnOf({ agentId: 'thr_child', intent: 'vault audit' })
    await mountWith({
      rewind: null,
      rows: [
        { kind: ETranscriptKind.User, id: 'u1', text: 'audit it', at: at(0) },
        {
          kind: ETranscriptKind.Agent,
          id: 'a1',
          text: 'Final answer',
          streaming: false,
          at: at(2),
        },
      ],
      answers: new Set(['a1']),
      spawns: feedOf({ spawns: [spawn] }),
    })

    expect(follows('vault audit', 'Final answer')).toBe(true)
  })

  it('still folds a card above the last reply when no turn markers name an answer', async () => {
    const spawn = spawnOf({ agentId: 'thr_child', intent: 'vault audit' })
    await mountWith({
      rewind: null,
      rows: [
        { kind: ETranscriptKind.User, id: 'u1', text: 'audit it', at: at(0) },
        { kind: ETranscriptKind.Tools, id: 'tl1', calls: [callAt('c1')], at: at(1) },
        {
          kind: ETranscriptKind.Agent,
          id: 'a1',
          text: 'Final answer',
          streaming: false,
          at: at(2),
        },
      ],
      answers: new Set(),
      spawns: feedOf({ spawns: [spawn] }),
    })

    expect(follows('Worked for', 'vault audit')).toBe(true)
    expect(follows('vault audit', 'Final answer')).toBe(true)
  })
})
