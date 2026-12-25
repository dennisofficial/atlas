'use client'

import type { McpMoveTarget } from '@dltech/atlas-client/settings'

import type { McpMove } from '../data/shared/use-mcp-move'
import { LibraryMenuItem } from './library-row-menu'
import { moveMenuEntriesOf } from './move-menu-entries'

export function McpMoveItem({ name, move }: { name: string; move: McpMove }) {
  const entries = moveMenuEntriesOf<McpMoveTarget>({
    branches: move.branches,
    onSelect: (target) => void move.move({ name, target }),
  })
  return entries.map((entry) => <LibraryMenuItem key={entry.label} entry={entry} />)
}
