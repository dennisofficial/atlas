import type { KeyBinding, ScrollBoxRenderable } from '@opentui/core'
import React, { useEffect, useRef } from 'react'

import { type Hint } from '../hint-layout'
import { type PressHandlers, usePress } from '../hooks/use-press'
import { useRelaxedThumb } from '../scrollbar-thumb'
import { glyph, theme } from '../theme'
import { EThreadFocus, noticeIdOf } from '../thread-polling'
import {
  matchingThreads,
  scrollTargetOf,
  selectedThread,
  shownGroups,
  type ThreadRow,
  type ThreadsState,
} from '../threads-model'
import {
  BottomDrawer,
  drawerCells,
  DrawerGap,
  DrawerHeading,
  DrawerHints,
  DrawerLine,
} from './drawer'
import { clipSpans } from './sidebar/cells'
import { Spans, type Span } from './spans'
import { ThreadGroupLine } from './thread-group-line'
import { CURRENT_LABEL, MAIN_LABEL, ThreadLine } from './thread-line'
import { ThreadNoticeLine } from './thread-notice-line'

export const THREADS_HEADING = 'Conversations'

export const NO_THREADS = 'No other conversations here yet.'

export const NO_MATCHES = 'Nothing matches that.'

/** Rows the list shows at once; taller listings scroll inside the box. */
export const THREAD_LIST_ROWS = 16

const FILTER_PLACEHOLDER = 'type to filter'

/**
 * macOS's rub-out-the-line. ⌘ reaches a terminal only under the kitty keyboard protocol, which
 * reports it as `super`; OpenTUI's default keymap binds nothing to it, so a single-line field
 * answers it against the whole value.
 */
const FILTER_BINDINGS: KeyBinding[] = [
  { name: 'backspace', super: true, action: 'delete-to-line-start' },
]

const HINTS: readonly Hint[] = [
  { key: '↑↓', label: 'pick' },
  { key: '⏎', label: 'open' },
  { key: 'type', label: 'filter' },
  { key: '^e', label: 'archived' },
  { key: '^k', label: 'commits' },
  { key: 'esc', label: 'close' },
]

const GROUPED_HINTS: readonly Hint[] = [
  ...HINTS.slice(0, 2),
  { key: '⇧↑↓', label: 'move project' },
  ...HINTS.slice(2),
]

const NOTICE_HINTS: readonly Hint[] = [
  { key: '←→', label: 'pick' },
  { key: '⏎', label: 'select' },
  { key: 'tab', label: 'conversations' },
  { key: 'esc', label: 'close' },
]

const noticeHintsOf = (hints: readonly Hint[]): readonly Hint[] => [
  ...hints.slice(0, 2),
  { key: 'tab', label: 'actions' },
  ...hints.slice(2),
]

function TextLine(props: {
  spans: readonly Span[]
  cells: number
  press?: PressHandlers
}): React.ReactNode {
  return (
    <DrawerLine {...(props.press === undefined ? {} : { press: props.press })}>
      <text>
        <Spans spans={clipSpans({ spans: props.spans, cells: props.cells })} />
      </text>
    </DrawerLine>
  )
}

function FilterLine(props: {
  query: string
  onQueryChange: (value: string) => void
}): React.ReactNode {
  return (
    <DrawerLine>
      <box flexDirection="row" flexGrow={1}>
        <text fg={theme.accent}>{`${glyph.marker} `}</text>
        <input
          flexGrow={1}
          value={props.query}
          focused
          placeholder={FILTER_PLACEHOLDER}
          textColor={theme.bright}
          placeholderColor={theme.hint}
          cursorColor={theme.caretBg}
          keyBindings={FILTER_BINDINGS}
          onInput={props.onQueryChange}
        />
      </box>
    </DrawerLine>
  )
}

export function Threads(props: {
  width: number
  state: ThreadsState
  overlay?: boolean
  onPick: (row: ThreadRow) => void
  onDismiss: () => void
  onQueryChange: (query: string) => void
  onInstallNotice: (installUrl: string) => void
  onDismissNotice: (repoFullName: string) => void
}): React.ReactNode {
  const cells = drawerCells({ width: props.width })
  const press = usePress()
  const scroller = useRef<ScrollBoxRenderable | null>(null)
  const relax = useRelaxedThumb()
  const { state } = props
  const matches = matchingThreads(state)
  const selected = selectedThread(state)
  const empty = state.rows.length === 0
  const filteredOut = !empty && matches.length === 0
  const groups = shownGroups(state)
  const groupAt = new Map(groups.map((group) => [group.firstThreadId, group]))
  const noticed = groups.some((group) => group.notice !== undefined)
  const scrollTarget = scrollTargetOf({ state })
  const hints =
    state.focus === EThreadFocus.Notice
      ? NOTICE_HINTS
      : state.groups === undefined
        ? HINTS
        : noticed
          ? noticeHintsOf(GROUPED_HINTS)
          : GROUPED_HINTS

  useEffect(() => {
    const box = scroller.current
    if (box === null || scrollTarget === undefined) return
    box.scrollChildIntoView(scrollTarget)
  }, [scrollTarget])

  return (
    <BottomDrawer
      overlay={props.overlay === true}
      footer={<DrawerHints hints={hints} cells={cells} onDismiss={props.onDismiss} />}
    >
      <box flexDirection="column" flexShrink={0}>
        <DrawerHeading label={THREADS_HEADING} />
        <FilterLine query={state.query} onQueryChange={props.onQueryChange} />
        <DrawerGap />
      </box>
      <scrollbox
        ref={(box: ScrollBoxRenderable | null) => {
          scroller.current = box
          relax(box)
        }}
        height={THREAD_LIST_ROWS}
        flexShrink={0}
        focusable={false}
      >
        {state.loading ? (
          <TextLine spans={[{ text: 'listing…', fg: theme.hint }]} cells={cells} />
        ) : null}
        {matches.map((row) => {
          const group = groupAt.get(row.threadId)
          const notice = group?.notice
          const focusedAction =
            notice !== undefined &&
            state.focus === EThreadFocus.Notice &&
            selected?.groupKey === group?.key
              ? (state.actionIndex ?? 0)
              : -1
          return (
            <React.Fragment key={row.threadId}>
              {group === undefined ? null : <ThreadGroupLine group={group} cells={cells} />}
              {notice === undefined || group === undefined ? null : (
                <ThreadNoticeLine
                  notice={notice}
                  noticeId={noticeIdOf(group.key)}
                  cells={cells}
                  focusedAction={focusedAction}
                  onInstall={props.onInstallNotice}
                  onDismiss={props.onDismissNotice}
                />
              )}
              <ThreadLine
                row={row}
                cells={cells}
                now={state.openedAt}
                selected={selected?.threadId === row.threadId}
                press={press(() => props.onPick(row))}
              />
            </React.Fragment>
          )
        })}
        {!state.loading && empty ? (
          <TextLine spans={[{ text: NO_THREADS, fg: theme.hint }]} cells={cells} />
        ) : null}
        {filteredOut ? (
          <TextLine spans={[{ text: NO_MATCHES, fg: theme.hint }]} cells={cells} />
        ) : null}
      </scrollbox>
      <DrawerGap />
      {state.failure === null ? null : (
        <TextLine spans={[{ text: state.failure, fg: theme.warn }]} cells={cells} />
      )}
    </BottomDrawer>
  )
}

export { CURRENT_LABEL, MAIN_LABEL }
