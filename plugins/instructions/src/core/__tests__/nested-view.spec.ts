import { EContextSlot, type RecordEvent } from '@dltech/atlas-core'
import { foldedViewOf, listedByContext, viewLogOf } from '@dltech/atlas-plugin-sdk/testing'
import { describe, expect, it } from 'bun:test'

import {
  NESTED_VIEW,
  nestedInstructionsView,
  nestedRecordsContent,
  type NestedInstructionsState,
} from '..'

const KEYS = ['AGENTS.md', 'src/AGENTS.md', 'src/deep/AGENTS.md']

const recordedNestedOf = (events: readonly RecordEvent[]): ReadonlyMap<string, string> => {
  const recorded = new Map<string, string>()
  for (const event of events) {
    if (event.type !== 'context-loaded' || event.slot !== EContextSlot.NestedInstructions) continue
    recorded.set(event.key, event.content)
  }
  return recorded
}

const pool = KEYS.flatMap((key) =>
  ['one', 'two', 'three'].map((content) => ({
    type: 'context-loaded',
    slot: EContextSlot.NestedInstructions,
    key,
    content: `${key} ${content}`,
  })),
)

describe('the nested instructions view', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    it(`records the content the plugin context log records, seed ${seed}`, () => {
      const log = viewLogOf({ seed, length: 100, pool, edits: true })
      const state = foldedViewOf<NestedInstructionsState>({
        views: [nestedInstructionsView],
        log,
        name: NESTED_VIEW,
      })
      const recorded = recordedNestedOf(listedByContext(log))
      for (const key of [...KEYS, 'other/AGENTS.md']) {
        for (const content of ['one', 'two', 'three', 'four'].map((each) => `${key} ${each}`)) {
          expect(nestedRecordsContent({ state, key, content })).toBe(recorded.get(key) === content)
        }
      }
    })
  }
})
