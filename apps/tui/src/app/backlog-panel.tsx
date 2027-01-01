import { useTerminalDimensions } from '@opentui/react'
import React from 'react'

import { BACKLOG_STATE_WORD } from '@dltech/atlas-client/backlog'
import { EBacklogState } from '@dltech/atlas-core'

import { Panel } from '../ui/components/panel'
import { clipSpans } from '../ui/components/sidebar/cells'
import { Spans } from '../ui/components/spans'
import { fitHints, hintSpans, type Hint } from '../ui/hint-layout'
import { theme } from '../ui/theme'
import {
  BACKLOG_EMPTY,
  BACKLOG_ITEM_HINTS,
  BACKLOG_LIST_HINTS,
  BACKLOG_NO_PROJECT,
  BACKLOG_NOTICE_HINTS,
  BACKLOG_RETRY_HINT,
  backlogBlocksOf,
  EBacklogTone,
  type BacklogBlock,
} from './backlog-panel-model'
import { BacklogRows } from './backlog-panel-rows'
import { EBacklogView, type BacklogPanel, type BacklogView } from './use-backlog-panel'

const TONE: Readonly<Record<EBacklogTone, string>> = {
  [EBacklogTone.Body]: theme.bright,
  [EBacklogTone.Meta]: theme.meta,
  [EBacklogTone.Warn]: theme.warn,
}

const clamped = (args: { value: number; low: number; high: number }): number =>
  Math.min(args.high, Math.max(args.low, args.value))

const hintsOf = (view: BacklogView): readonly Hint[] => {
  const failed = 'failure' in view && view.failure !== null
  const hints =
    view.kind === EBacklogView.List
      ? BACKLOG_LIST_HINTS
      : view.kind === EBacklogView.Item
        ? BACKLOG_ITEM_HINTS
        : BACKLOG_NOTICE_HINTS
  return failed ? [BACKLOG_RETRY_HINT, ...hints] : hints
}

const labelOf = (view: BacklogView): string => {
  if (view.kind === EBacklogView.Item) return ` #${view.item.number} `
  if (view.kind === EBacklogView.List || view.kind === EBacklogView.NoProject) return ' backlog '
  return view.number === null ? ' backlog ' : ` #${view.number} `
}

const badgeOf = (view: BacklogView): string => {
  if (view.kind === EBacklogView.Item) return BACKLOG_STATE_WORD[view.item.state]
  if (view.kind !== EBacklogView.List) return ''
  const waiting = view.items.filter((item) => item.state === EBacklogState.NeedsDecision).length
  const open = `${view.total} open`
  return waiting === 0 ? open : `${waiting} to decide · ${open}`
}

function Paragraph(props: { text: string; fg: string }): React.ReactNode {
  return (
    <box flexShrink={0}>
      <text fg={props.fg} wrapMode="word">
        {props.text}
      </text>
    </box>
  )
}

function Block(props: { block: BacklogBlock }): React.ReactNode {
  return (
    <box flexDirection="column" flexShrink={0} paddingBottom={1}>
      {props.block.heading === '' ? null : (
        <Paragraph text={props.block.heading} fg={theme.accent} />
      )}
      {props.block.lines.map((line, index) => (
        <Paragraph key={index} text={line.text} fg={TONE[line.tone]} />
      ))}
    </box>
  )
}

function Body(props: { panel: BacklogPanel; cells: number; height: number }): React.ReactNode {
  const { view } = props.panel

  if (view.kind === EBacklogView.NoProject) {
    return <Paragraph text={BACKLOG_NO_PROJECT} fg={theme.meta} />
  }
  if (view.kind === EBacklogView.Loading) {
    return <Paragraph text="reading the backlog…" fg={theme.hint} />
  }
  if (view.kind === EBacklogView.Failed) {
    return <Paragraph text={`Could not read the backlog: ${view.failure}`} fg={theme.warn} />
  }

  const stale =
    view.failure === null ? null : (
      <Paragraph text={`Could not refresh: ${view.failure}`} fg={theme.warn} />
    )

  if (view.kind === EBacklogView.List) {
    const more = view.total - view.items.length
    return (
      <>
        {view.items.length === 0 ? <Paragraph text={BACKLOG_EMPTY} fg={theme.meta} /> : null}
        <BacklogRows
          groups={view.groups}
          items={view.items}
          index={view.index}
          cells={props.cells}
          limit={clamped({ value: Math.floor((props.height - 14) / 2), low: 2, high: 8 })}
          onPick={props.panel.handlePick}
        />
        {more > 0 ? (
          <Paragraph text={`${more} more in the web, Mac or iPhone app`} fg={theme.hint} />
        ) : null}
        {stale}
      </>
    )
  }

  const blocks = backlogBlocksOf({ item: view.item, entries: view.entries, now: Date.now() })
  return (
    <>
      <scrollbox
        key={view.item.number}
        ref={props.panel.attachScroll}
        height={clamped({ value: props.height - 10, low: 6, high: 28 })}
        flexShrink={0}
        focusable={false}
      >
        {blocks.map((block) => (
          <Block key={block.heading} block={block} />
        ))}
      </scrollbox>
      {stale}
    </>
  )
}

export function BacklogPanelView(props: { width: number; panel: BacklogPanel }): React.ReactNode {
  const { height } = useTerminalDimensions()
  const width = clamped({ value: props.width - 12, low: 40, high: 84 })
  const cells = width - 4
  const { view } = props.panel

  return (
    <box
      position="absolute"
      top={2}
      left={0}
      right={0}
      bottom={2}
      zIndex={30}
      alignItems="center"
      justifyContent="center"
    >
      <Panel
        width={width}
        fill={theme.panelBg}
        band={theme.panelBand}
        label={
          <text fg={theme.accent} bg={theme.panelBg}>
            {labelOf(view)}
          </text>
        }
        badge={
          <text fg={theme.meta} bg={theme.panelBg}>
            {badgeOf(view)}
          </text>
        }
        footer={
          <text>
            <Spans
              spans={clipSpans({
                spans: hintSpans({
                  hints: fitHints({ hints: hintsOf(view), cells }),
                  keyColour: theme.meta,
                }),
                cells,
              })}
            />
          </text>
        }
      >
        <Body panel={props.panel} cells={cells} height={height} />
      </Panel>
    </box>
  )
}
