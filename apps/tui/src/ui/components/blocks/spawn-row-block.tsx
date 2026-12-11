import type { TextNodeRenderable } from '@opentui/core'
import React, { useEffect, useMemo, useRef } from 'react'

import {
  ESpawnTone,
  spawnElapsedOf,
  spawnToneOf,
  type SpawnItem,
} from '@dltech/atlas-client/transcript'

import { useClickRegion } from '../../hooks/use-click-region'
import { subscribeTicker } from '../../hooks/use-shimmer-clock'
import { theme } from '../../theme'
import { SpinnerGlyph } from '../shimmer-line'
import { Spans, type Span } from '../spans'
import { ELAPSED_RESERVE_CELLS, spawnMarkOf, spawnRowHeadOf, truncateSpansOf } from './spawn-lines'

const TICK_MS = 1_000

const MARK_GAP = ' '

const DETAIL_INDENT = '  '

export function SpawnRowBlock(props: {
  item: SpawnItem
  cells: number
  now: number
  onOpen?: ((agentId: string) => void) | undefined
}): React.ReactNode {
  const running = spawnToneOf(props.item.status) === ESpawnTone.Running

  const mark = spawnMarkOf(props.item)
  const region = useClickRegion(
    props.onOpen === undefined || props.item.agentId.length === 0
      ? undefined
      : () => props.onOpen?.(props.item.agentId),
  )
  const head = useMemo(
    () =>
      spawnRowHeadOf({
        item: props.item,
        now: props.now,
        cells: props.cells - MARK_GAP.length - 1,
      }),
    [props.item, props.now, props.cells],
  )

  const elapsedRef = useRef<TextNodeRenderable>(null)
  const latest = useRef(props)
  latest.current = props

  useEffect(() => {
    if (!running) return

    const write = (now: number): void => {
      const node = elapsedRef.current
      if (node === null) return
      node.children = [
        spawnElapsedOf({ item: latest.current.item, now }).padEnd(ELAPSED_RESERVE_CELLS),
      ]
    }
    write(Date.now())
    return subscribeTicker({ intervalMs: TICK_MS, onTick: write })
  }, [running, props.item])

  const washOf = (span: Span): Span => ({ ...span, ...region.wash })
  const detailSpans =
    head.detail === null
      ? null
      : truncateSpansOf({
          spans: [
            head.detail.fg === undefined
              ? { text: `${DETAIL_INDENT}${head.detail.text}` }
              : { text: `${DETAIL_INDENT}${head.detail.text}`, fg: head.detail.fg },
          ],
          cells: props.cells,
        }).map(washOf)

  return (
    <box flexDirection="column" flexShrink={0} {...region.handlers}>
      <text wrapMode="none" width={props.cells} flexShrink={0}>
        {running ? (
          <>
            <SpinnerGlyph fg={mark.fg} />
            <span fg={theme.meta} {...region.wash}>
              {MARK_GAP}
            </span>
          </>
        ) : (
          <span fg={mark.fg} {...region.wash}>
            {`${mark.text}${MARK_GAP}`}
          </span>
        )}
        <Spans spans={head.before.map(washOf)} />
        <span
          ref={elapsedRef}
          {...(head.elapsed.fg === undefined ? {} : { fg: head.elapsed.fg })}
          {...region.wash}
        >
          {head.elapsed.text}
        </span>
        {head.after.length === 0 ? null : <Spans spans={head.after.map(washOf)} />}
      </text>
      {detailSpans === null ? null : (
        <text wrapMode="none" width={props.cells} flexShrink={0}>
          <Spans spans={detailSpans} />
        </text>
      )}
    </box>
  )
}
