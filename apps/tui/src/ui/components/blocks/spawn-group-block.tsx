import React, { useMemo, useState } from 'react'

import { spawnGroupSummaryOf, type SpawnItem } from '@dltech/atlas-client/transcript'

import { useClickRegion } from '../../hooks/use-click-region'
import { Spans } from '../spans'
import { SpawnRowBlock } from './spawn-row-block'
import { spawnGroupHeadSpansOf } from './spawn-lines'

const MEMBER_INDENT = 2

export function SpawnGroupBlock(props: {
  items: readonly SpawnItem[]
  cells: number
  now: number
  onOpen?: ((agentId: string) => void) | undefined
}): React.ReactNode {
  const summary = useMemo(
    () => spawnGroupSummaryOf({ items: props.items, now: props.now }),
    [props.items, props.now],
  )
  const [toggled, setToggled] = useState<boolean | null>(null)
  const open = toggled ?? summary.running

  const region = useClickRegion(() => setToggled((current) => !(current ?? summary.running)))
  const head = useMemo(
    () =>
      spawnGroupHeadSpansOf({
        items: props.items,
        now: props.now,
        cells: props.cells,
        expanded: open,
      }).map((span) => ({ ...span, ...region.wash })),
    [props.items, props.now, props.cells, open, region.hovered],
  )

  return (
    <box flexDirection="column" flexShrink={0} marginBottom={1}>
      <text wrapMode="none" width={props.cells} flexShrink={0} {...region.handlers}>
        <Spans spans={head} />
      </text>
      {open ? (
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
