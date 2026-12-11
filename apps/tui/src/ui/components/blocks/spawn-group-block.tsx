import type { TextNodeRenderable } from '@opentui/core'
import React, { useEffect, useMemo, useRef } from 'react'

import {
  formatElapsed,
  spawnGroupSummaryOf,
  spawnRunning,
  type SpawnItem,
} from '@dltech/atlas-client/transcript'

import { useClickRegion } from '../../hooks/use-click-region'
import { subscribeTicker } from '../../hooks/use-shimmer-clock'
import { Spans, type Span } from '../spans'
import { SpawnRowBlock } from './spawn-row-block'
import { ELAPSED_RESERVE_CELLS, spawnGroupHeadOf } from './spawn-lines'

const MEMBER_INDENT = 2

const TICK_MS = 1_000

export function SpawnGroupBlock(props: {
  items: readonly SpawnItem[]
  cells: number
  now: number
  open?: boolean | undefined
  onToggle?: ((open: boolean) => void) | undefined
  onOpen?: ((agentId: string) => void) | undefined
}): React.ReactNode {
  const running = useMemo(() => props.items.some(spawnRunning), [props.items])
  const expanded = props.open ?? running

  const region = useClickRegion(
    props.onToggle === undefined ? undefined : () => props.onToggle?.(!expanded),
  )
  const head = useMemo(
    () =>
      spawnGroupHeadOf({
        items: props.items,
        now: props.now,
        cells: props.cells,
        expanded,
      }),
    [props.items, props.now, props.cells, expanded],
  )

  const elapsedRef = useRef<TextNodeRenderable>(null)
  const latest = useRef(props)
  latest.current = props

  useEffect(() => {
    if (!running) return

    const write = (now: number): void => {
      const node = elapsedRef.current
      if (node === null) return
      const summary = spawnGroupSummaryOf({ items: latest.current.items, now })
      node.children = [formatElapsed(summary.spanMs).padEnd(ELAPSED_RESERVE_CELLS)]
    }
    write(Date.now())
    return subscribeTicker({ intervalMs: TICK_MS, onTick: write })
  }, [running, props.items])

  const washOf = (span: Span): Span => ({ ...span, ...region.wash })

  return (
    <box flexDirection="column" flexShrink={0} marginBottom={1}>
      <text wrapMode="none" width={props.cells} flexShrink={0} {...region.handlers}>
        <Spans spans={head.before.map(washOf)} />
        <span
          ref={elapsedRef}
          {...(head.elapsed.fg === undefined ? {} : { fg: head.elapsed.fg })}
          {...region.wash}
        >
          {head.elapsed.text}
        </span>
        <Spans spans={head.after.map(washOf)} />
      </text>
      {expanded ? (
        <box flexDirection="column" flexShrink={0} paddingLeft={MEMBER_INDENT}>
          {props.items.map((item) => (
            <SpawnRowBlock
              key={item.agentId}
              item={item}
              cells={props.cells - MEMBER_INDENT}
              now={props.now}
              {...(props.onOpen === undefined ? {} : { onOpen: props.onOpen })}
            />
          ))}
        </box>
      ) : null}
    </box>
  )
}
