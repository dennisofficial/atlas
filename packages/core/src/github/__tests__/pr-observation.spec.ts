import { describe, expect, it } from 'bun:test'

import { EPrState, pullStateOfSample } from '../pr-observation'

const MERGED_AT = '2026-11-18T00:00:00Z'

describe('pullStateOfSample', () => {
  it.each([
    { name: 'open', state: 'open', draft: false, mergedAt: null, expected: EPrState.Open },
    { name: 'open draft', state: 'open', draft: true, mergedAt: null, expected: EPrState.Draft },
    { name: 'closed', state: 'closed', draft: false, mergedAt: null, expected: EPrState.Closed },
    {
      name: 'closed draft',
      state: 'closed',
      draft: true,
      mergedAt: null,
      expected: EPrState.Closed,
    },
    {
      name: 'merged',
      state: 'closed',
      draft: false,
      mergedAt: MERGED_AT,
      expected: EPrState.Merged,
    },
    {
      name: 'merged draft',
      state: 'closed',
      draft: true,
      mergedAt: MERGED_AT,
      expected: EPrState.Merged,
    },
  ])('reads $name pull requests as $expected', ({ state, draft, mergedAt, expected }) => {
    expect(pullStateOfSample({ state, draft, mergedAt })).toBe(expected)
  })
})
