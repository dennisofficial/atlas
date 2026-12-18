import { registerDom, unregisterDom } from '@/lib/__tests__/happy-dom-globals'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test'

import { EAgentStatus } from '@dltech/atlas-core'
import { EWorkAction } from '@dltech/atlas-client/transcript'
import { EToolKind, EToolState } from '@dltech/atlas-ui/ai/tool'

import { ETranscriptKind } from '../data/transcript-items'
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

const spawnOf = (args: { agentId: string; intent: string; at: string; endedAt: string }) => ({
  kind: ETranscriptKind.Spawn as const,
  id: `evt_${args.agentId}`,
  agentId: args.agentId,
  agentType: 'explore',
  intent: args.intent,
  status: EAgentStatus.Finished,
  brief: `Audit ${args.intent}`,
  result: `Found ${args.intent}`,
  at: args.at,
  endedAt: args.endedAt,
})

const reportOf = (args: { agentId: string; intent: string; at: string }) => ({
  kind: ETranscriptKind.Report as const,
  id: `report_${args.agentId}`,
  agentId: args.agentId,
  agentType: 'explore',
  intent: args.intent,
  elapsed: '3s',
  failed: false,
  ending: true as const,
  report: `Found ${args.intent}`,
  at: args.at,
})

const feedOf = (args: { spawns: ReturnType<typeof spawnOf>[] }): SpawnFeed => ({
  docked: [],
  landedIds: new Set(args.spawns.map((spawn) => spawn.agentId)),
  spawns: args.spawns,
})

const follows = (first: string, second: string): boolean => {
  const text = document.body.textContent ?? ''
  return text.indexOf(first) >= 0 && text.indexOf(first) < text.indexOf(second)
}

describe('background runs without work', () => {
  it('keeps earlier assistant messages visible, with the card below the reply that ended the run', async () => {
    const spawn = spawnOf({
      agentId: 'thr_child',
      intent: 'vault audit',
      at: at(1),
      endedAt: at(2),
    })
    await mountWith({
      rewind: null,
      rows: [
        { kind: ETranscriptKind.User, id: 'u1', text: 'audit it', at: at(0) },
        {
          kind: ETranscriptKind.Agent,
          id: 'a1',
          text: 'Earlier note',
          streaming: false,
          at: at(1),
        },
        {
          kind: ETranscriptKind.Agent,
          id: 'a2',
          text: 'Final answer',
          streaming: false,
          at: at(3),
        },
      ],
      answers: new Set(['a2']),
      spawns: feedOf({ spawns: [spawn] }),
    })

    expect(document.body.textContent).toContain('Earlier note')
    expect(follows('Earlier note', 'Final answer')).toBe(true)
    expect(follows('Final answer', 'vault audit')).toBe(true)
    expect(document.querySelectorAll('button[data-slot="worked-divider"]')).toHaveLength(0)
  })

  it('keeps an earlier tool call visible through the ordinary fold, with the card below the reply', async () => {
    const spawn = spawnOf({
      agentId: 'thr_child',
      intent: 'vault audit',
      at: at(1),
      endedAt: at(2),
    })
    await mountWith({
      rewind: null,
      rows: [
        { kind: ETranscriptKind.User, id: 'u1', text: 'audit it', at: at(0) },
        { kind: ETranscriptKind.Tools, id: 'tl1', calls: [callAt('c1')], at: at(1) },
        {
          kind: ETranscriptKind.Agent,
          id: 'a2',
          text: 'Final answer',
          streaming: false,
          at: at(3),
        },
      ],
      answers: new Set(['a2']),
      spawns: feedOf({ spawns: [spawn] }),
    })

    expect(follows('Worked for', 'Final answer')).toBe(true)
    expect(follows('Final answer', 'vault audit')).toBe(true)
  })
})

describe('background run reports', () => {
  it('keeps a report from an agent outside the run as an ordinary row', async () => {
    const spawn = spawnOf({
      agentId: 'thr_child',
      intent: 'vault audit',
      at: at(1),
      endedAt: at(2),
    })
    await mountWith({
      rewind: null,
      rows: [
        { kind: ETranscriptKind.User, id: 'u1', text: 'audit it', at: at(0) },
        reportOf({ agentId: 'thr_other', intent: 'token audit', at: at(3) }),
        {
          kind: ETranscriptKind.Agent,
          id: 'a2',
          text: 'Final answer',
          streaming: false,
          at: at(4),
        },
      ],
      answers: new Set(['a2']),
      spawns: feedOf({ spawns: [spawn] }),
    })

    expect(document.body.textContent).toContain('token audit')
    expect(follows('vault audit', 'token audit')).toBe(true)
    expect(follows('token audit', 'Final answer')).toBe(true)
    expect(document.querySelectorAll('[id="agent-spawn-thr_child"]')).toHaveLength(1)
  })
})
