import { describe, expect, it } from 'bun:test'

import { EAgentStatus } from '@dltech/atlas-core'

import type { SpawnItem } from '../spawns'
import {
  ESpawnDetailTone,
  ESpawnRunKind,
  ESpawnTone,
  spawnDetailOf,
  spawnGroupSummaryOf,
  spawnModelOf,
  spawnRunsOf,
  spawnToneOf,
} from '../spawn-rows'

const itemOf = (extra: Partial<SpawnItem> = {}): SpawnItem => ({
  id: 'evt_1',
  agentId: 'thr_child',
  agentType: 'explore',
  intent: 'vault audit',
  status: EAgentStatus.Running,
  ...extra,
})

describe('spawnToneOf', () => {
  it('collapses the live statuses into running', () => {
    expect(spawnToneOf(EAgentStatus.Running)).toBe(ESpawnTone.Running)
    expect(spawnToneOf(EAgentStatus.Blocked)).toBe(ESpawnTone.Running)
    expect(spawnToneOf(EAgentStatus.Paused)).toBe(ESpawnTone.Running)
    expect(spawnToneOf(EAgentStatus.WaitingForModel)).toBe(ESpawnTone.Running)
  })

  it('maps the three settled statuses', () => {
    expect(spawnToneOf(EAgentStatus.Finished)).toBe(ESpawnTone.Done)
    expect(spawnToneOf(EAgentStatus.Stopped)).toBe(ESpawnTone.Stopped)
    expect(spawnToneOf(EAgentStatus.Failed)).toBe(ESpawnTone.Failed)
  })
})

describe('spawnModelOf', () => {
  it('reads the provider and drops a leading Claude from the label', () => {
    expect(
      spawnModelOf(
        itemOf({ model: { ref: 'anthropic/claude-sonnet-4-5', label: 'Claude Sonnet 4.5' } }),
      ),
    ).toEqual({ providerId: 'anthropic', modelId: 'claude-sonnet-4-5', label: 'Sonnet 4.5' })
  })

  it('keeps a label that carries no Claude prefix', () => {
    expect(spawnModelOf(itemOf({ model: { ref: 'openai/gpt-5', label: 'GPT-5' } }))).toEqual({
      providerId: 'openai',
      modelId: 'gpt-5',
      label: 'GPT-5',
    })
  })

  it('is null without a model and for a ref that does not parse', () => {
    expect(spawnModelOf(itemOf())).toBeNull()
    expect(spawnModelOf(itemOf({ model: { ref: 'nope', label: 'Nope' } }))).toBeNull()
  })
})

describe('spawnDetailOf', () => {
  it('shows the live report of a running spawn', () => {
    expect(spawnDetailOf(itemOf({ result: 'Halfway there' }))).toEqual({
      text: 'Halfway there',
      tone: ESpawnDetailTone.Muted,
      live: true,
    })
  })

  it('falls back to the brief of a running spawn before its first report', () => {
    expect(spawnDetailOf(itemOf({ brief: 'Audit the vault' }))).toEqual({
      text: 'Audit the vault',
      tone: ESpawnDetailTone.Muted,
      live: true,
    })
  })

  it('is null for a running spawn with nothing said', () => {
    expect(spawnDetailOf(itemOf())).toBeNull()
  })

  it('shows the failure cause in the error tone', () => {
    expect(
      spawnDetailOf(itemOf({ status: EAgentStatus.Failed, errorText: 'boom', result: 'ignored' })),
    ).toEqual({ text: 'boom', tone: ESpawnDetailTone.Error, live: false })
  })

  it('shows the settled result for a finished or stopped spawn', () => {
    expect(
      spawnDetailOf(itemOf({ status: EAgentStatus.Finished, result: 'Found 3 issues' })),
    ).toEqual({ text: 'Found 3 issues', tone: ESpawnDetailTone.Muted, live: false })
    expect(spawnDetailOf(itemOf({ status: EAgentStatus.Stopped, result: 'Partial' }))).toEqual({
      text: 'Partial',
      tone: ESpawnDetailTone.Muted,
      live: false,
    })
  })

  it('takes the first non-empty trimmed line of a multi-line text', () => {
    expect(spawnDetailOf(itemOf({ result: '\n   \n  Found three  \nmore detail' }))?.text).toBe(
      'Found three',
    )
  })

  it('strips bold, inline code and emphasis markers from the first line', () => {
    expect(
      spawnDetailOf(
        itemOf({ result: '**Functionally clean at `a768e63a`. All five checks pass.**' }),
      )?.text,
    ).toBe('Functionally clean at a768e63a. All five checks pass.')
    expect(
      spawnDetailOf(
        itemOf({
          status: EAgentStatus.Finished,
          result: 'Done. Pushed to `db-local-migrate-check` at **7e096064**.',
        }),
      )?.text,
    ).toBe('Done. Pushed to db-local-migrate-check at 7e096064.')
  })

  it('strips headings, list markers and quotes and renders links as their text', () => {
    expect(
      spawnDetailOf(itemOf({ result: '## Review the [diff](https://x.test) now' }))?.text,
    ).toBe('Review the diff now')
    expect(spawnDetailOf(itemOf({ result: '- *italic* item' }))?.text).toBe('italic item')
    expect(spawnDetailOf(itemOf({ result: '> quoted opening line' }))?.text).toBe(
      'quoted opening line',
    )
    expect(spawnDetailOf(itemOf({ result: '1. first ordered step' }))?.text).toBe(
      'first ordered step',
    )
  })

  it('keeps underscores inside a snake_case word', () => {
    expect(spawnDetailOf(itemOf({ result: 'Edited db_local_migrate_check.ts' }))?.text).toBe(
      'Edited db_local_migrate_check.ts',
    )
  })

  it('skips a horizontal rule or code fence and takes the next real line', () => {
    expect(spawnDetailOf(itemOf({ result: '---\n\n**Settled.** Ran the suite' }))?.text).toBe(
      'Settled. Ran the suite',
    )
    expect(spawnDetailOf(itemOf({ result: '```ts\nconst x = 1\n```' }))?.text).toBe('const x = 1')
  })

  it('is null for empty and whitespace text', () => {
    expect(spawnDetailOf(itemOf({ result: '' }))).toBeNull()
    expect(spawnDetailOf(itemOf({ result: '   \n\t \n' }))).toBeNull()
    expect(spawnDetailOf(itemOf({ status: EAgentStatus.Finished, result: '  ' }))).toBeNull()
  })
})

describe('spawnRunsOf', () => {
  const isSpawn = (row: string): boolean => row.startsWith('s')

  it('renders a lone spawn as a card of one', () => {
    expect(spawnRunsOf({ rows: ['s1'], isSpawn })).toEqual([
      { kind: ESpawnRunKind.Group, rows: ['s1'] },
    ])
  })

  it('groups two or more consecutive spawns', () => {
    expect(spawnRunsOf({ rows: ['s1', 's2', 's3'], isSpawn })).toEqual([
      { kind: ESpawnRunKind.Group, rows: ['s1', 's2', 's3'] },
    ])
  })

  it('splits two groups by a non-spawn row and keeps order', () => {
    expect(spawnRunsOf({ rows: ['t', 's1', 's2', 't', 's3', 's4'], isSpawn })).toEqual([
      { kind: ESpawnRunKind.Row, row: 't' },
      { kind: ESpawnRunKind.Group, rows: ['s1', 's2'] },
      { kind: ESpawnRunKind.Row, row: 't' },
      { kind: ESpawnRunKind.Group, rows: ['s3', 's4'] },
    ])
  })

  it('keeps a trailing group whole', () => {
    expect(spawnRunsOf({ rows: ['t', 's1', 's2'], isSpawn })).toEqual([
      { kind: ESpawnRunKind.Row, row: 't' },
      { kind: ESpawnRunKind.Group, rows: ['s1', 's2'] },
    ])
  })

  it('is empty for no rows', () => {
    expect(spawnRunsOf({ rows: [], isSpawn })).toEqual([])
  })

  it('merges adjacent spawns of one spawn step and keeps other steps apart', () => {
    const groups: Record<string, string | undefined> = {
      s1: 'step-1',
      s2: 'step-1',
      s3: 'step-2',
      s4: undefined,
    }
    expect(
      spawnRunsOf({ rows: ['s1', 's2', 's3', 's4'], isSpawn, groupOf: (row) => groups[row] }),
    ).toEqual([
      { kind: ESpawnRunKind.Group, rows: ['s1', 's2'] },
      { kind: ESpawnRunKind.Group, rows: ['s3'] },
      { kind: ESpawnRunKind.Group, rows: ['s4'] },
    ])
  })
})

describe('spawnGroupSummaryOf', () => {
  const at = (seconds: number) => `2026-10-22T10:00:${String(seconds).padStart(2, '0')}.000Z`
  const now = Date.parse(at(59))

  it('titles a lone sub-agent by its intent', () => {
    const summary = spawnGroupSummaryOf({
      items: [itemOf({ status: EAgentStatus.Finished, at: at(1), endedAt: at(5) })],
      now,
    })
    expect(summary.title).toBe('vault audit')
  })

  it('names every non-zero bucket in running, done, stopped, failed order', () => {
    const summary = spawnGroupSummaryOf({
      items: [
        itemOf({ status: EAgentStatus.Finished, at: at(1), endedAt: at(2) }),
        itemOf({ status: EAgentStatus.Failed, at: at(1), endedAt: at(2), errorText: 'boom' }),
        itemOf({ status: EAgentStatus.Stopped, at: at(1), endedAt: at(2) }),
        itemOf({ status: EAgentStatus.Running, at: at(1) }),
        itemOf({ status: EAgentStatus.Finished, at: at(1), endedAt: at(2) }),
        itemOf({ status: EAgentStatus.Running, at: at(1) }),
      ],
      now,
    })
    expect(summary.title).toBe('6 sub-agents')
    expect(summary.counts).toBe('2 running, 2 done, 1 stopped, 1 failed')
    expect(summary.running).toBe(true)
  })

  it('omits the empty buckets', () => {
    const summary = spawnGroupSummaryOf({
      items: [
        itemOf({ status: EAgentStatus.Finished, at: at(1), endedAt: at(2) }),
        itemOf({ status: EAgentStatus.Finished, at: at(1), endedAt: at(2) }),
      ],
      now,
    })
    expect(summary.counts).toBe('2 done')
    expect(summary.running).toBe(false)
  })

  it('measures the settled span from the earliest start to the latest end', () => {
    const summary = spawnGroupSummaryOf({
      items: [
        itemOf({ status: EAgentStatus.Finished, at: at(2), endedAt: at(5) }),
        itemOf({ status: EAgentStatus.Finished, at: at(10), endedAt: at(20) }),
      ],
      now,
    })
    expect(summary.spanMs).toBe(18_000)
  })

  it('counts the wall clock of parallel members once rather than their sum', () => {
    const summary = spawnGroupSummaryOf({
      items: [
        itemOf({ status: EAgentStatus.Finished, at: at(0), endedAt: at(10) }),
        itemOf({ status: EAgentStatus.Finished, at: at(0), endedAt: at(10) }),
      ],
      now,
    })
    expect(summary.spanMs).toBe(10_000)
  })

  it('measures a running group to now', () => {
    const summary = spawnGroupSummaryOf({
      items: [
        itemOf({ status: EAgentStatus.Finished, at: at(1), endedAt: at(3) }),
        itemOf({ status: EAgentStatus.Running, at: at(5) }),
      ],
      now,
    })
    expect(summary.spanMs).toBe(58_000)
  })

  it('is zero when no member has a parsable start', () => {
    const summary = spawnGroupSummaryOf({
      items: [itemOf({ status: EAgentStatus.Finished, endedAt: at(5) })],
      now,
    })
    expect(summary.spanMs).toBe(0)
  })
})
