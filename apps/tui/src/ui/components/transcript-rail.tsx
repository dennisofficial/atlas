import React, { useEffect, useMemo, useState } from 'react'

import { useClickRegion } from '../hooks/use-click-region'
import { MarkdownView } from '../markdown/markdown-view'
import type { RailTick } from '../rail-ticks'
import { theme } from '../theme'
import { PANEL_INSET, PANEL_PAD, Panel } from './panel'
import { wrapCells } from './sidebar/cells'

export const RAIL_WIDTH = 2

const PREVIEW_MIN_WIDTH = 10

const PREVIEW_ROWS = 10

const PANEL_EDGE_ROWS = 2

const ELLIPSIS = '…'

const TICK_NEAR = '━'

const TICK_FAR = '─'

const NEAR_FOCUS = 0.5

const BLANK = '  '

function TickRow(props: {
  tick: RailTick
  onHover: (tick: RailTick) => void
  onLeave: (tick: RailTick) => void
  onJump: () => void
}): React.ReactNode {
  const { hovered, handlers } = useClickRegion(props.onJump)

  return (
    <text
      wrapMode="none"
      fg={props.tick.colour}
      {...(hovered ? { bg: theme.selectedBg } : {})}
      {...handlers}
      onMouseOver={() => {
        handlers.onMouseOver?.()
        props.onHover(props.tick)
      }}
      onMouseOut={() => {
        handlers.onMouseOut?.()
        props.onLeave(props.tick)
      }}
    >
      {`${props.tick.focus >= NEAR_FOCUS ? TICK_NEAR : TICK_FAR} `}
    </text>
  )
}

function previewOf(args: { text: string; columns: number }): {
  source: string
  rows: number
  cut: boolean
} {
  const kept: string[] = []
  let rows = 0
  for (const line of args.text.split('\n')) {
    const wrapped = line.trim() === '' ? [''] : wrapCells({ text: line, cells: args.columns })
    const room = PREVIEW_ROWS - 1 - rows
    if (wrapped.length > room) {
      kept.push(...wrapped.slice(0, Math.max(0, room)))
      return { source: kept.join('\n'), rows: Math.max(1, rows + Math.max(0, room)) + 1, cut: true }
    }
    kept.push(line)
    rows += wrapped.length
  }
  return { source: args.text, rows: Math.max(1, rows), cut: false }
}

function TickPreview(props: { tick: RailTick; rows: number; width: number }): React.ReactNode {
  const slab = Math.max(PREVIEW_MIN_WIDTH, props.width - RAIL_WIDTH - 2)
  const columns = Math.max(1, slab - PANEL_INSET - PANEL_PAD)
  const preview = previewOf({ text: props.tick.text, columns })
  const top = Math.min(
    Math.max(0, props.tick.row - 1),
    Math.max(0, props.rows - preview.rows - PANEL_EDGE_ROWS),
  )

  return (
    <box
      position="absolute"
      left={RAIL_WIDTH}
      top={top}
      zIndex={10}
      backgroundColor={theme.panelBg}
    >
      <Panel rail={theme.court.yours} fill={theme.panelBg} width={slab}>
        <MarkdownView source={preview.source} width={columns} fg={theme.body} bg={theme.panelBg} />
        {preview.cut ? <text fg={theme.dim}>{ELLIPSIS}</text> : null}
      </Panel>
    </box>
  )
}

export function TranscriptRail(props: {
  ticks: readonly RailTick[]
  rows: number
  width: number
  onJumpTo: (key: string) => void
}): React.ReactNode {
  const [hovered, setHovered] = useState<RailTick | null>(null)

  useEffect(() => {
    setHovered(null)
  }, [props.ticks])

  const byRow = useMemo(
    () => new Map(props.ticks.map((tick) => [tick.row, tick] as const)),
    [props.ticks],
  )

  const handleLeave = (tick: RailTick): void =>
    setHovered((current) => (current?.key === tick.key ? null : current))

  const lines: React.ReactNode[] = []
  for (let row = 0; row < props.rows; row += 1) {
    const tick = byRow.get(row)
    lines.push(
      tick === undefined ? (
        <text key={`rail:${row}`} wrapMode="none">
          {BLANK}
        </text>
      ) : (
        <TickRow
          key={`rail:${tick.key}`}
          tick={tick}
          onHover={setHovered}
          onLeave={handleLeave}
          onJump={() => props.onJumpTo(tick.key)}
        />
      ),
    )
  }

  return (
    <React.Fragment>
      <box width={RAIL_WIDTH} flexShrink={0} flexDirection="column">
        {lines}
      </box>
      {hovered === null ? null : (
        <TickPreview tick={hovered} rows={props.rows} width={props.width} />
      )}
    </React.Fragment>
  )
}
