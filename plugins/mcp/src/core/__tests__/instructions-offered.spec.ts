import { EContextSlot, type RecordEvent } from '@dltech/atlas-core'
import { foldedViewOf, listedByContext, viewLogOf } from '@dltech/atlas-plugin-sdk/testing'
import { describe, expect, it } from 'bun:test'

import {
  MCP_INSTRUCTIONS_VIEW,
  mcpInstructionsOfferedView,
  type OfferedInstructionsState,
} from '../instructions-offered'

const oracleOffered = (events: readonly RecordEvent[]): ReadonlyMap<string, string> => {
  const offered = new Map<string, string>()
  for (const event of events) {
    if (event.type !== 'context-loaded' || event.slot !== EContextSlot.McpInstructions) continue
    if (event.content === '') offered.delete(event.key)
    else offered.set(event.key, event.content)
  }
  return offered
}

const pool = ['docs', 'git', 'db', 'search'].flatMap((key) =>
  ['', 'first', 'second'].map((content) => ({
    type: 'context-loaded',
    slot: EContextSlot.McpInstructions,
    key,
    content: content === '' ? '' : `${key} ${content}`,
  })),
)

describe('the offered MCP instructions view', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    it(`offers what the plugin context log offered, in the same order, seed ${seed}`, () => {
      const log = viewLogOf({ seed, length: 100, pool, edits: true })
      const state = foldedViewOf<OfferedInstructionsState>({
        views: [mcpInstructionsOfferedView],
        log,
        name: MCP_INSTRUCTIONS_VIEW,
      })
      const folded = new Map(state.map((entry) => [entry.key, entry.content]))
      const oracle = oracleOffered(listedByContext(log))
      expect([...folded]).toEqual([...oracle])
    })
  }
})
