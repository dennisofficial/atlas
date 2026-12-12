import { describe, expect, it } from 'bun:test'

import type { StreamSessionRow } from '@dltech/atlas-protocol'

import { stableSessionRowsOf } from '../stable-session-rows'

const row = (overrides: Partial<StreamSessionRow> = {}): StreamSessionRow => ({
  sessionId: 'ses_1',
  projectId: 'atlas',
  title: 'Pentester System Design',
  naming: false,
  mainThreadId: 'thr_1',
  model: { ref: 'anthropic/claude-opus-5-5', effort: 'high', fast: false },
  createdAt: '2026-12-12T08:00:00.000Z',
  updatedAt: '2026-12-12T09:00:00.000Z',
  archivedAt: null,
  primaryBranch: 'dennis/pentest',
  pullRequest: null,
  ...overrides,
})

const copyOf = (source: readonly StreamSessionRow[]): StreamSessionRow[] =>
  source.map((entry) => structuredClone(entry))

describe('stableSessionRowsOf', () => {
  it('takes the first list as it arrives', () => {
    const first = [row()]
    expect(stableSessionRowsOf({ previous: undefined, next: first })).toBe(first)
  })

  it('keeps the list a feed tick repeats field for field', () => {
    const held = [row(), row({ sessionId: 'ses_2', title: 'Christmas Program Setup' })]
    const stable = stableSessionRowsOf({ previous: held, next: copyOf(held) })

    expect(stable).toBe(held)
    expect(stable[0]).toBe(held[0])
    expect(stable[1]).toBe(held[1])
  })

  it('keeps every row it repeats and swaps only the row whose field changed', () => {
    const first = row()
    const second = row({ sessionId: 'ses_2', title: 'Christmas Program Setup' })
    const held = [first, second]
    const changed = { ...structuredClone(second), updatedAt: '2026-12-12T09:30:00.000Z' }
    const next = [structuredClone(first), changed]
    const stable = stableSessionRowsOf({ previous: held, next })

    expect(stable).not.toBe(held)
    expect(stable[0]).toBe(held[0])
    expect(stable[1]).toBe(changed)
  })

  it('reads a nested change as a change', () => {
    const first = row()
    const held = [first]
    const changed = {
      ...structuredClone(first),
      model: { ref: 'anthropic/claude-opus-5-5', effort: 'low' as const, fast: false },
    }
    const next = [changed]
    const stable = stableSessionRowsOf({ previous: held, next })

    expect(stable).not.toBe(held)
    expect(stable[0]).toBe(changed)
  })

  it('reads an added field as a change', () => {
    const first = row()
    const held = [first]
    const next = [{ ...structuredClone(first), headSeq: 12 }]
    const stable = stableSessionRowsOf({ previous: held, next })

    expect(stable).not.toBe(held)
    expect(stable[0]).toBe(next[0])
  })

  it('takes the next list when its length differs', () => {
    const held = [row()]
    const next = [...copyOf(held), row({ sessionId: 'ses_2', title: 'Second' })]

    expect(stableSessionRowsOf({ previous: held, next })).toBe(next)
  })
})
