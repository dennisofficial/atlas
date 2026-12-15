import type { ScrollBoxRenderable } from '@opentui/core'
import React, { useEffect, useRef } from 'react'

import type { ArchivedRow } from '../archived-rows'
import type { Hint } from '../hint-layout'
import { useClickRegion } from '../hooks/use-click-region'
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
  onPick: () => void
}): React.ReactNode {
  const click = useClickRegion(props.onPick)
  const band = props.selected ? theme.hoverBg : click.wash.bg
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
      <DrawerLine press={click.handlers} {...(band === undefined ? {} : { band })}>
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
        <DrawerLine press={click.handlers} {...(band === undefined ? {} : { band })}>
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
  const scope = useClickRegion(props.onToggleScope)
  const more = useClickRegion(props.onMore)
  const scroller = useRef<ScrollBoxRenderable | null>(null)
  const empty = !props.loading && props.rows.length === 0
  const picked = props.rows[props.index]
  const restore = useClickRegion(picked && (() => props.onRestore(picked)))
  useEffect(() => {
    if (picked) scroller.current?.scrollChildIntoView(picked.sessionId)
  }, [picked])

  return (
    <BottomDrawer
      overlay
      footer={<DrawerHints hints={HINTS} cells={cells} onDismiss={props.onDismiss} />}
    >
      <box flexDirection="column" flexShrink={0}>
        <DrawerHeading label={ARCHIVED_HEADING} />
        <DrawerLine press={scope.handlers} {...(scope.hovered ? { band: theme.hoverBg } : {})}>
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
      <scrollbox ref={scroller} height={ROW_ROWS} flexShrink={0} focusable={false}>
        {props.rows.map((row, index) => (
          <RowLines
            key={row.sessionId}
            row={row}
            cells={cells}
            selected={index === props.index}
            now={props.now}
            project={props.projectNameOf(row.projectId)}
            onPick={() => props.onPick(row)}
          />
        ))}
        {props.loading ? (
          <TextLine spans={[{ text: LOADING, fg: theme.hint }]} cells={cells} />
        ) : null}
        {empty ? <TextLine spans={[{ text: EMPTY, fg: theme.hint }]} cells={cells} /> : null}
        {props.more ? (
          <DrawerLine press={more.handlers} {...(more.hovered ? { band: theme.hoverBg } : {})}>
            <text>
              <Spans spans={[{ text: MORE_LINE, fg: theme.hint }]} />
            </text>
          </DrawerLine>
        ) : null}
        {picked === undefined ? null : (
          <DrawerLine
            press={restore.handlers}
            {...(restore.hovered ? { band: theme.hoverBg } : {})}
          >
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
