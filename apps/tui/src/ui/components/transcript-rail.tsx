import React, { useEffect, useMemo, useState } from 'react'

import { useClickRegion } from '../hooks/use-click-region'
import type { RailTick } from '../rail-ticks'
import { theme } from '../theme'
import { PANEL_PAD, Panel } from './panel'
import { truncateCells } from './sidebar/cells'

export const RAIL_WIDTH = 2

const PREVIEW_WIDTH = 54

const PREVIEW_ROWS = 3

const TICK_IN_VIEW = '━'

const TICK_AWAY = '─'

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
      fg={theme.accent}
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
      {`${props.tick.inView ? TICK_IN_VIEW : TICK_AWAY} `}
    </text>
  )
}

function TickPreview(props: { tick: RailTick; rows: number; width: number }): React.ReactNode {
  const width = Math.min(PREVIEW_WIDTH, Math.max(10, props.width - RAIL_WIDTH - 2))
  const top = Math.min(Math.max(0, props.tick.row - 1), Math.max(0, props.rows - PREVIEW_ROWS))

  return (
    <box position="absolute" left={RAIL_WIDTH + 1} top={top} zIndex={10}>
      <Panel rail={theme.court.yours} fill={theme.panelBg} width={width}>
        <text fg={theme.body} wrapMode="none">
          {truncateCells({ text: props.tick.preview, cells: width - PANEL_PAD * 2 })}
        </text>
      </Panel>
    </box>
  )
}

/**
 * A minimap of the conversation down the left edge: one tick per operator message, at its share of
 * the content height. Bright where the block is on screen, dim where it is above or below. Hovering
 * a tick names the message, and clicking it puts that block at the top of the transcript.
 */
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
