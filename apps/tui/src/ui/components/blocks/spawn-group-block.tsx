import type { TextNodeRenderable } from '@opentui/core'
import React, { useEffect, useMemo, useRef, useState } from 'react'

import {
  cardMemberRunning,
  cardSummaryOf,
  formatElapsed,
  SPAWN_LIST_CAP,
  spawnCapOf,
  ECardMemberKind,
  type CardMember,
} from '@dltech/atlas-client/transcript'

import { useClickRegion } from '../../hooks/use-click-region'
import { subscribeTicker } from '../../hooks/use-shimmer-clock'
import { theme } from '../../theme'
import { Spans, type Span } from '../spans'
import { ShellRowBlock } from './shell-row-block'
import { SpawnRowBlock } from './spawn-row-block'
import { ELAPSED_RESERVE_CELLS, spawnGroupHeadOf } from './spawn-lines'

const MEMBER_INDENT = 2

const TICK_MS = 1_000

function ShowAllLine(props: { cells: number; total: number; onShow: () => void }): React.ReactNode {
  const region = useClickRegion(props.onShow)
  return (
    <text wrapMode="none" width={props.cells} flexShrink={0} {...region.handlers}>
      <span fg={theme.hint} {...region.wash}>
        {`Show all ${props.total}`}
      </span>
    </text>
  )
}

const memberKeyOf = (member: CardMember): string => member.item.id

export function SpawnGroupBlock(props: {
  members: readonly CardMember[]
  cells: number
  now: number
  open?: boolean | undefined
  onToggle?: ((open: boolean) => void) | undefined
  onOpen?: ((agentId: string) => void) | undefined
}): React.ReactNode {
  const running = useMemo(
    () => props.members.some((member) => cardMemberRunning(member)),
    [props.members],
  )
  const expanded = props.open ?? (running && props.members.length > 1)
  const [showAll, setShowAll] = useState(false)

  const shown = useMemo(
    () =>
      showAll
        ? props.members
        : spawnCapOf({
            members: props.members,
            isRunning: cardMemberRunning,
            shown: SPAWN_LIST_CAP,
          }).visible,
    [props.members, showAll],
  )
  const hidden = props.members.length - shown.length

  const region = useClickRegion(
    props.onToggle === undefined ? undefined : () => props.onToggle?.(!expanded),
  )
  const head = useMemo(
    () =>
      spawnGroupHeadOf({
        members: props.members,
        now: props.now,
        cells: props.cells,
        expanded,
      }),
    [props.members, props.now, props.cells, expanded],
  )

  const elapsedRef = useRef<TextNodeRenderable>(null)
  const latest = useRef(props)
  latest.current = props

  useEffect(() => {
    if (!running) return

    const write = (now: number): void => {
      const node = elapsedRef.current
      if (node === null) return
      const summary = cardSummaryOf({ members: latest.current.members, now })
      node.children = [formatElapsed(summary.spanMs).padEnd(ELAPSED_RESERVE_CELLS)]
    }
    write(Date.now())
    return subscribeTicker({ intervalMs: TICK_MS, onTick: write })
  }, [running, props.members])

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
          {shown.map((member) =>
            member.kind === ECardMemberKind.Agent ? (
              <SpawnRowBlock
                key={memberKeyOf(member)}
                item={member.item}
                cells={props.cells - MEMBER_INDENT}
                now={props.now}
                {...(props.onOpen === undefined ? {} : { onOpen: props.onOpen })}
              />
            ) : (
              <ShellRowBlock
                key={memberKeyOf(member)}
                shell={member.item}
                cells={props.cells - MEMBER_INDENT}
                now={props.now}
              />
            ),
          )}
          {hidden > 0 ? (
            <ShowAllLine
              cells={props.cells - MEMBER_INDENT}
              total={props.members.length}
              onShow={() => setShowAll(true)}
            />
          ) : null}
        </box>
      ) : null}
    </box>
  )
}
