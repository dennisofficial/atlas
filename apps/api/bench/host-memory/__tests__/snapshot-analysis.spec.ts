import { describe, expect, it } from 'bun:test'

import { analyzeSnapshot } from '../snapshot-analysis'

const snapshot = {
  snapshot: {
    meta: {
      node_fields: [
        'type',
        'name',
        'id',
        'self_size',
        'edge_count',
        'trace_node_id',
        'detachedness',
      ],
      edge_fields: ['type', 'name_or_index', 'to_node'],
      node_types: [['hidden', 'object', 'string']],
      edge_types: [['context', 'element', 'property', 'internal', 'hidden', 'shortcut', 'weak']],
    },
  },
  nodes: [1, 0, 1, 10, 1, 0, 0, 1, 1, 2, 20, 1, 0, 0, 2, 3, 3, 500, 0, 0, 0],
  edges: [2, 2, 7, 2, 3, 14],
  strings: ['(GC roots)', 'Holder', 'cache', 'payload'],
}

describe('snapshot analysis', () => {
  it('aggregates by type and ranks the biggest retained subtree with its path', () => {
    const result = analyzeSnapshot(snapshot)
    expect(result.byType[0]?.key).toBe('string:(string)')
    expect(result.paths[0]?.treeBytes).toBe(520)
    expect(result.paths[0]?.path[0]).toContain('Holder')
  })
})
