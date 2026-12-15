import React from 'react'

import type { CommitRow } from '../../app/project-commits-model'
import type { Hint } from '../hint-layout'
import { useClickRegion } from '../hooks/use-click-region'
import { glyph, theme } from '../theme'
import {
  BottomDrawer,
  drawerCells,
  DrawerGap,
  DrawerHeading,
  DrawerHints,
  DrawerLine,
} from './drawer'
import { clipSpans, spanCells } from './sidebar/cells'
import { Spans, type Span } from './spans'

export const COMMITS_HEADING = 'Recent commits'

const LOADING = 'reading the branch…'

const EMPTY = 'This project has no commits to show.'

const MORE = 'more on the branch — g'

const ROW_ROWS = 12

const CHECKS_INK = {
  passing: theme.ok,
  failing: theme.warn,
  pending: theme.meta,
} as const

const HINTS: readonly Hint[] = [
  { key: '↑↓', label: 'pick' },
  { key: '⏎', label: 'open' },
  { key: 'esc', label: 'close' },
]

function TextLine(props: { spans: readonly Span[]; cells: number }): React.ReactNode {
  return (
    <DrawerLine>
      <text>
        <Spans spans={clipSpans({ spans: props.spans, cells: props.cells })} />
      </text>
    </DrawerLine>
  )
}

function marksOf(row: CommitRow): readonly Span[] {
  const marks: Span[] = []
  if (row.verified) marks.push({ text: 'verified  ', fg: theme.meta })
  if (row.checks !== null) marks.push({ text: `${row.checks}  `, fg: CHECKS_INK[row.checks] })
  return marks
}

function CommitLines(props: {
  row: CommitRow
  cells: number
  selected: boolean
  onPick: () => void
}): React.ReactNode {
  const click = useClickRegion(props.onPick)
  const band = props.selected ? theme.hoverBg : click.wash.bg
  const mark: Span = {
    text: `${glyph.available} `,
    fg: props.selected ? theme.accent : theme.hint,
  }
  const sha: Span = { text: `${props.row.shortSha} `, fg: theme.meta }
  const subject: Span = {
    text: props.row.subject,
    fg: props.selected ? theme.bright : theme.body,
  }
  const age: Span = { text: props.row.age, fg: theme.hint }
  const gap = Math.max(1, props.cells - spanCells([mark, sha, subject, age]))
  const detail: readonly Span[] = [
    { text: `  ${props.row.authors}`, fg: theme.meta },
    ...marksOf(props.row).map((span) => ({ ...span, text: `  ${span.text}` })),
  ]

  return (
    <box id={props.row.sha} flexDirection="column" flexShrink={0}>
      <DrawerLine press={click.handlers} {...(band === undefined ? {} : { band })}>
        <text>
          <Spans
            spans={clipSpans({
              spans: [mark, sha, subject, { text: ' '.repeat(gap) }, age],
              cells: props.cells,
            })}
          />
        </text>
      </DrawerLine>
      <DrawerLine press={click.handlers} {...(band === undefined ? {} : { band })}>
        <text>
          <Spans spans={clipSpans({ spans: detail, cells: props.cells })} />
        </text>
      </DrawerLine>
    </box>
  )
}

export function ProjectCommits(props: {
  width: number
  projectName: string
  rows: readonly CommitRow[]
  index: number
  loading: boolean
  compareUrl: string | null
  failure: string | null
  onPick: (row: CommitRow) => void
  onOpenAll: () => void
  onDismiss: () => void
}): React.ReactNode {
  const cells = drawerCells({ width: props.width })
  const more = useClickRegion(props.onOpenAll)
  const empty = !props.loading && props.rows.length === 0

  return (
    <BottomDrawer
      overlay
      footer={<DrawerHints hints={HINTS} cells={cells} onDismiss={props.onDismiss} />}
    >
      <box flexDirection="column" flexShrink={0}>
        <DrawerHeading label={`${COMMITS_HEADING} — ${props.projectName}`} />
        <DrawerGap />
      </box>
      <scrollbox height={ROW_ROWS} flexShrink={0} focusable={false}>
        {props.rows.map((row, index) => (
          <CommitLines
            key={row.sha}
            row={row}
            cells={cells}
            selected={index === props.index}
            onPick={() => props.onPick(row)}
          />
        ))}
        {props.loading ? (
          <TextLine spans={[{ text: LOADING, fg: theme.hint }]} cells={cells} />
        ) : null}
        {empty ? <TextLine spans={[{ text: EMPTY, fg: theme.hint }]} cells={cells} /> : null}
        {props.compareUrl === null ? null : (
          <DrawerLine press={more.handlers} {...(more.hovered ? { band: theme.hoverBg } : {})}>
            <text>
              <Spans spans={[{ text: MORE, fg: theme.hint }]} />
            </text>
          </DrawerLine>
        )}
        {props.failure === null ? null : (
          <TextLine spans={[{ text: props.failure, fg: theme.warn }]} cells={cells} />
        )}
      </scrollbox>
      <DrawerGap />
    </BottomDrawer>
  )
}
