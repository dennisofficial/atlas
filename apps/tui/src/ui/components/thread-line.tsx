import React from 'react'

import { EExecutionLocation } from '@dltech/atlas-core'

import type { PressHandlers } from '../hooks/use-press'
import { cloudSandboxBadge } from '../thread-badges'
import { glyph, theme } from '../theme'
import { threadAge, visibleChips, type ThreadRow } from '../threads-model'
import { DrawerLine } from './drawer'
import { clipSpans, spanCells } from './sidebar/cells'
import { Spans, type Span } from './spans'

export const CURRENT_LABEL = '(current)'

export const MAIN_LABEL = `${glyph.home} main`

const GUTTER = ' '.repeat(2)

export function ThreadLine(props: {
  row: ThreadRow
  cells: number
  selected: boolean
  now: number
  press: PressHandlers
}): React.ReactNode {
  const band = props.selected ? theme.hoverBg : undefined
  const age = threadAge({ updatedAt: props.row.updatedAt, now: props.now })
  const trailing = props.row.active ? CURRENT_LABEL : age

  const mark: Span = {
    text: `${props.row.active ? glyph.active : glyph.available} `,
    fg: props.row.active ? theme.accent : theme.hint,
  }

  const label: Span = {
    text: props.row.label,
    fg: props.selected ? theme.bright : props.row.titled ? theme.hover : theme.hint,
  }

  const right: Span = { text: trailing, fg: theme.hint }
  const gap = Math.max(1, props.cells - spanCells([mark, label, right]))

  const badge =
    props.row.location === EExecutionLocation.Cloud
      ? cloudSandboxBadge({ state: props.row.sandbox })
      : null

  const place: Span =
    badge !== null
      ? badge
      : {
          text:
            props.row.worktree === undefined
              ? MAIN_LABEL
              : `${glyph.worktree} ${props.row.worktree.branch}`,
          fg: theme.hint,
        }

  const chips = props.row.chips ?? []
  const placeSpans: Span[] = [{ text: GUTTER }, place]
  const budget = Math.max(0, props.cells - spanCells(placeSpans) - (chips.length === 0 ? 0 : 2))
  const visible = visibleChips({ chips, cells: budget })

  const chipSpans: Span[] = visible.shown.flatMap((chip, index) => [
    { text: '  ' },
    { text: ` ${chip.label} `, fg: chip.ink, bg: chip.ground } as Span,
    ...(index === visible.shown.length - 1 && visible.overflow > 0
      ? [{ text: '  ' }, { text: `+${visible.overflow}`, fg: theme.hint } as Span]
      : []),
  ])
  if (visible.shown.length === 0 && visible.overflow > 0) {
    chipSpans.push({ text: '  ' }, { text: `+${visible.overflow}`, fg: theme.hint })
  }

  return (
    <box id={props.row.threadId} flexDirection="column" flexShrink={0}>
      <DrawerLine press={props.press} {...(band === undefined ? {} : { band })}>
        <text>
          <Spans
            spans={clipSpans({
              spans: [mark, label, { text: ' '.repeat(gap) }, right],
              cells: props.cells,
            })}
          />
        </text>
      </DrawerLine>
      <DrawerLine press={props.press} {...(band === undefined ? {} : { band })}>
        <text>
          <Spans spans={clipSpans({ spans: [...placeSpans, ...chipSpans], cells: props.cells })} />
        </text>
      </DrawerLine>
    </box>
  )
}
