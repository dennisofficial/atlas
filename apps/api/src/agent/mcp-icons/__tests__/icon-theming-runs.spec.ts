import { describe, expect, it } from 'bun:test'

import { IconThemingRuns } from '../icon-theming-runs'
import type { McpIconRow } from '../mcp-icon-rows'

const HOST = 'mcp.linear.app'

const rowOf = (overrides: Partial<McpIconRow> = {}): McpIconRow => ({
  host: HOST,
  outcome: 'server',
  sourceRef: null,
  lightFile: 'light.png',
  darkFile: null,
  resolvedAt: new Date('2026-11-29T00:00:00Z'),
  lightEdge: null,
  darkEdge: null,
  themedAt: null,
  ...overrides,
})

const rig = () => {
  const started: McpIconRow[] = []
  const gates: (() => void)[] = []
  const runs = new IconThemingRuns((row) => {
    started.push(row)
    return new Promise<void>((resolve) => gates.push(resolve))
  })
  const settle = () => {
    for (const gate of gates.splice(0)) gate()
  }
  return { runs, started, settle }
}

describe('IconThemingRuns', () => {
  it('starts one run for a stale read of the row it has already themed', async () => {
    const { runs, started, settle } = rig()
    const row = rowOf()

    const first = runs.request(row)
    expect(runs.request(row)).toBeUndefined()
    settle()
    await first

    expect(runs.request(row)).toBeUndefined()
    expect(started).toHaveLength(1)
  })

  it('starts a run for a newer row of the same host', async () => {
    const { runs, started, settle } = rig()
    const first = runs.request(rowOf())
    settle()
    await first

    const second = runs.request(rowOf({ resolvedAt: new Date('2026-11-30T00:00:00Z') }))
    settle()
    await second

    expect(started).toHaveLength(2)
  })

  it('skips a row that carries no stored file', () => {
    const { runs, started } = rig()

    expect(runs.request(rowOf({ lightFile: null, darkFile: null }))).toBeUndefined()
    expect(started).toHaveLength(0)
  })

  it('skips a row that is already themed', () => {
    const { runs, started } = rig()

    expect(runs.request(rowOf({ themedAt: new Date('2026-11-30T00:00:00Z') }))).toBeUndefined()
    expect(started).toHaveLength(0)
  })

  it('starts again after a failed run', async () => {
    const runs = new IconThemingRuns(() => Promise.reject(new Error('media')))
    const row = rowOf()

    await runs.request(row)
    expect(runs.request(row)).toBeDefined()
  })
})
