import React from 'react'

import { BACKLOG_STATE_WORD, backlogGroupOf, type BacklogGroup } from '@dltech/atlas-client/backlog'
import { EBacklogState } from '@dltech/atlas-core'
import type { BacklogItemSummary } from '@dltech/atlas-protocol'

import { clipSpans } from '../ui/components/sidebar/cells'
import { Spans, type Span } from '../ui/components/spans'
import { useClickRegion } from '../ui/hooks/use-click-region'
import { menuWindow } from '../ui/menu-model'
import { theme } from '../ui/theme'
import { BACKLOG_GROUP_WORD, backlogRowFactsOf } from './backlog-panel-model'

const stateInkOf = (state: EBacklogState): string => {
  if (state === EBacklogState.NeedsDecision) return theme.warn
  if (state === EBacklogState.InProgress || state === EBacklogState.InReview) return theme.ok
  return theme.meta
}

function Row(props: {
  item: BacklogItemSummary
  cells: number
  selected: boolean
  onPick: () => void
}): React.ReactNode {
  const click = useClickRegion(props.onPick)
  const band = props.selected ? theme.hoverBg : click.wash.bg
  const number = `#${props.item.number} `
  const title: readonly Span[] = [
    { text: number, fg: theme.meta },
    { text: props.item.title, fg: props.selected ? theme.bright : theme.body },
  ]
  const facts = backlogRowFactsOf(props.item)
  const detail: readonly Span[] = [
    { text: ' '.repeat(number.length) },
    { text: BACKLOG_STATE_WORD[props.item.state], fg: stateInkOf(props.item.state) },
    { text: facts.map((fact) => ` · ${fact}`).join(''), fg: theme.hint },
  ]

  return (
    <box
      flexDirection="column"
      flexShrink={0}
      {...(band === undefined ? {} : { backgroundColor: band })}
      {...click.handlers}
    >
      <text>
        <Spans spans={clipSpans({ spans: title, cells: props.cells })} />
      </text>
      <text>
        <Spans spans={clipSpans({ spans: detail, cells: props.cells })} />
      </text>
    </box>
  )
}

export function BacklogRows(props: {
  groups: readonly BacklogGroup[]
  items: readonly BacklogItemSummary[]
  index: number
  cells: number
  limit: number
  onPick: (number: number) => void
}): React.ReactNode {
  const window = menuWindow({ entries: props.items, index: props.index, rows: props.limit })

  return window.visible.map((item, offset) => {
    const group = backlogGroupOf(item)
    const previous = window.visible[offset - 1]
    const heads = previous === undefined || backlogGroupOf(previous) !== group
    return (
      <box key={item.number} flexDirection="column" flexShrink={0}>
        {heads && props.groups.length > 1 ? (
          <box height={1} flexShrink={0}>
            <text fg={theme.accent}>{BACKLOG_GROUP_WORD[group]}</text>
          </box>
        ) : null}
        <Row
          item={item}
          cells={props.cells}
          selected={window.start + offset === props.index}
          onPick={() => props.onPick(item.number)}
        />
      </box>
    )
  })
}
