import React from 'react'

import { theme } from '../theme'
import type { ThreadGroup } from '../threads-model'
import { DrawerLine } from './drawer'
import { clipSpans, spanCells } from './sidebar/cells'
import { Spans, type Span } from './spans'

export function ThreadGroupLine(props: { group: ThreadGroup; cells: number }): React.ReactNode {
  const label: Span = { text: props.group.label, fg: theme.meta }
  const unread: Span[] =
    props.group.unreadCount > 0
      ? [{ text: '  ' }, { text: `${props.group.unreadCount} unread`, fg: theme.accent }]
      : []
  const count: Span = { text: `${props.group.rowCount}`, fg: theme.hint }
  const gap = Math.max(1, props.cells - spanCells([label, ...unread, count]))

  return (
    <DrawerLine>
      <text>
        <Spans
          spans={clipSpans({
            spans: [label, ...unread, { text: ' '.repeat(gap) }, count],
            cells: props.cells,
          })}
        />
      </text>
    </DrawerLine>
  )
}
