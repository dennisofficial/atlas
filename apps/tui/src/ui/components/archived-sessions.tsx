import React from 'react'

import type { ArchivedRow } from '../archived-rows'
import type { Hint } from '../hint-layout'
import type { PressHandlers } from '../hooks/use-press'
import { usePress } from '../hooks/use-press'
import { glyph, theme } from '../theme'
import { threadAge } from '../threads-model'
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

export const ARCHIVED_HEADING = 'Archived conversations'

const PLACEHOLDER = 'search titles and first messages'

const EMPTY = 'No archived conversation matches that.'

const LOADING = 'searching…'

const SANDBOX_GONE = 'sandbox removed'

const MORE_LINE = 'more below — ^j'

const RESTORE_LINE = 'restore the picked conversation — ^u'

const ROW_ROWS = 16

const HINTS: readonly Hint[] = [
  { key: '↑↓', label: 'pick' },
  { key: '⏎', label: 'open' },
  { key: '^u', label: 'restore' },
  { key: '^p', label: 'project' },
  { key: '^k', label: 'commits' },
  { key: '^j', label: 'more' },
  { key: 'esc', label: 'close' },
]

const ALL_PROJECTS = 'all projects'

function TextLine(props: { spans: readonly Span[]; cells: number }): React.ReactNode {
  return (
    <DrawerLine>
      <text>
        <Spans spans={clipSpans({ spans: props.spans, cells: props.cells })} />
      </text>
    </DrawerLine>
  )
}

function RowLines(props: {
  row: ArchivedRow
  cells: number
  selected: boolean
  now: number
  project: string | null
  press: PressHandlers
}): React.ReactNode {
  const band = props.selected ? theme.hoverBg : undefined
  const mark: Span = {
    text: `${glyph.available} `,
    fg: props.selected ? theme.accent : theme.hint,
  }
  const label: Span = {
    text: props.row.label,
    fg: props.selected ? theme.bright : props.row.titled ? theme.hover : theme.hint,
  }
  const age: Span = {
    text: threadAge({ updatedAt: props.row.updatedAt, now: props.now }),
    fg: theme.hint,
  }
  const gap = Math.max(1, props.cells - spanCells([mark, label, age]))

  const place: string[] = []
  if (props.project !== null) place.push(props.project)
  if (props.row.sandboxRemoved) place.push(SANDBOX_GONE)
  if (props.row.excerpt !== null) place.push(props.row.excerpt)
  const detail: Span = { text: `  ${place.join('  ')}`, fg: theme.meta }

  return (
    <box id={props.row.sessionId} flexDirection="column" flexShrink={0}>
      <DrawerLine press={props.press} {...(band === undefined ? {} : { band })}>
        <text>
          <Spans
            spans={clipSpans({
              spans: [mark, label, { text: ' '.repeat(gap) }, age],
              cells: props.cells,
            })}
          />
        </text>
      </DrawerLine>
      {place.length === 0 ? null : (
        <DrawerLine press={props.press} {...(band === undefined ? {} : { band })}>
          <text>
            <Spans spans={clipSpans({ spans: [detail], cells: props.cells })} />
          </text>
        </DrawerLine>
      )}
    </box>
  )
}

export function ArchivedSessions(props: {
  width: number
  query: string
  rows: readonly ArchivedRow[]
  index: number
  loading: boolean
  more: boolean
  scopeName: string | null
  failure: string | null
  now: number
  projectNameOf: (projectId: string | null) => string | null
  onQueryChange: (query: string) => void
  onPick: (row: ArchivedRow) => void
  onMore: () => void
  onRestore: (row: ArchivedRow) => void
  onToggleScope: () => void
  onDismiss: () => void
}): React.ReactNode {
  const cells = drawerCells({ width: props.width })
  const press = usePress()
  const empty = !props.loading && props.rows.length === 0
  const picked = props.rows[props.index]

  return (
    <BottomDrawer
      overlay
      footer={<DrawerHints hints={HINTS} cells={cells} onDismiss={props.onDismiss} />}
    >
      <box flexDirection="column" flexShrink={0}>
        <DrawerHeading label={ARCHIVED_HEADING} />
        <DrawerLine press={press(props.onToggleScope)}>
          <text>
            <Spans spans={[{ text: `  in ${props.scopeName ?? ALL_PROJECTS}`, fg: theme.hint }]} />
          </text>
        </DrawerLine>
        <DrawerLine>
          <box flexDirection="row" flexGrow={1}>
            <text fg={theme.accent}>{`${glyph.marker} `}</text>
            <input
              flexGrow={1}
              value={props.query}
              focused
              placeholder={PLACEHOLDER}
              textColor={theme.bright}
              placeholderColor={theme.hint}
              cursorColor={theme.caretBg}
              onInput={props.onQueryChange}
            />
          </box>
        </DrawerLine>
        <DrawerGap />
      </box>
      <scrollbox height={ROW_ROWS} flexShrink={0} focusable={false}>
        {props.rows.map((row, index) => (
          <RowLines
            key={row.sessionId}
            row={row}
            cells={cells}
            selected={index === props.index}
            now={props.now}
            project={props.projectNameOf(row.projectId)}
            press={press(() => props.onPick(row))}
          />
        ))}
        {props.loading ? (
          <TextLine spans={[{ text: LOADING, fg: theme.hint }]} cells={cells} />
        ) : null}
        {empty ? <TextLine spans={[{ text: EMPTY, fg: theme.hint }]} cells={cells} /> : null}
        {props.more ? (
          <DrawerLine press={press(props.onMore)}>
            <text>
              <Spans spans={[{ text: MORE_LINE, fg: theme.hint }]} />
            </text>
          </DrawerLine>
        ) : null}
        {picked === undefined ? null : (
          <DrawerLine press={press(() => props.onRestore(picked))}>
            <text>
              <Spans spans={[{ text: RESTORE_LINE, fg: theme.hint }]} />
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
