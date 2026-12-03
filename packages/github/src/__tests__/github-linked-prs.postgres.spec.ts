import { countQueries, useTestDatabase } from '@dltech/atlas-db/testing'
import { describe, expect, it } from 'bun:test'

import { cachedPrStates } from '../github-linked-prs'
import { seedPrState } from '../testing/github-seed'

const idsOf = (states: readonly { repoFullName: string; prNumber: number }[]): string[] =>
  states.map((state) => `${state.repoFullName}#${state.prNumber}`)

describe('cachedPrStates', () => {
  useTestDatabase()

  it('returns the exact pairs across two repos with overlapping numbers and no cross product', async () => {
    await seedPrState({
      repoFullName: 'compai/app',
      prNumber: 42,
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    })
    await seedPrState({
      repoFullName: 'compai/app',
      prNumber: 7,
      updatedAt: new Date('2026-01-02T00:00:00.000Z'),
    })
    await seedPrState({
      repoFullName: 'compai/other',
      prNumber: 7,
      updatedAt: new Date('2026-01-03T00:00:00.000Z'),
    })
    await seedPrState({
      repoFullName: 'compai/other',
      prNumber: 42,
      updatedAt: new Date('2026-01-04T00:00:00.000Z'),
    })
    await seedPrState({ repoFullName: 'compai/app', prNumber: 99 })
    const counted = countQueries()

    const states = await cachedPrStates([
      { repoFullName: 'compai/app', prNumber: 42 },
      { repoFullName: 'compai/other', prNumber: 7 },
      { repoFullName: 'compai/app', prNumber: 42 },
    ])
    const statements = counted.stop()

    expect(idsOf(states)).toEqual(['compai/app#42', 'compai/other#7'])
    expect(statements).toHaveLength(1)
  })

  it('matches a repo whose stored name is normalized', async () => {
    await seedPrState({ repoFullName: 'compai/app', prNumber: 42 })

    const states = await cachedPrStates([{ repoFullName: 'CompAI/App', prNumber: 42 }])

    expect(idsOf(states)).toEqual(['compai/app#42'])
  })

  it('answers nothing for no pairs', async () => {
    await seedPrState({})

    expect(await cachedPrStates([])).toEqual([])
  })
})
