import React, { useMemo } from 'react'

import { ESpawnTone, spawnToneOf, type SpawnItem } from '@dltech/atlas-client/transcript'

import { useClickRegion } from '../../hooks/use-click-region'
import { useShimmerClock } from '../../hooks/use-shimmer-clock'
import { theme } from '../../theme'
import { SpinnerGlyph } from '../shimmer-line'
import { Spans } from '../spans'
import { spawnMarkOf, spawnRowHeadSpansOf, truncateSpansOf } from './spawn-lines'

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
  const now = useShimmerClock({ active: running, intervalMs: TICK_MS }) || props.now

  const mark = spawnMarkOf(props.item)
  const region = useClickRegion(
    props.onOpen === undefined || props.item.agentId.length === 0
      ? undefined
      : () => props.onOpen?.(props.item.agentId),
  )
  const { line, detail } = useMemo(
    () => spawnRowHeadSpansOf({ item: props.item, now, cells: props.cells - MARK_GAP.length - 1 }),
    [props.item, now, props.cells],
  )
  const head = line.map((span) => ({ ...span, ...region.wash }))
  const detailSpans =
    detail === null
      ? null
      : truncateSpansOf({
          spans: [
            detail.fg === undefined
              ? { text: `${DETAIL_INDENT}${detail.text}` }
              : { text: `${DETAIL_INDENT}${detail.text}`, fg: detail.fg },
          ],
          cells: props.cells,
        }).map((span) => ({ ...span, ...region.wash }))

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
        <Spans spans={head} />
      </text>
      {detailSpans === null ? null : (
        <text wrapMode="none" width={props.cells} flexShrink={0}>
          <Spans spans={detailSpans} />
        </text>
      )}
    </box>
  )
}
