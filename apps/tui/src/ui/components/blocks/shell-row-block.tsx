import type { TextNodeRenderable } from '@opentui/core'
import React, { useEffect, useMemo, useRef } from 'react'

import { EShellTone, type ShellCardItem } from '@dltech/atlas-client/transcript'

import { subscribeTicker } from '../../hooks/use-shimmer-clock'
import { Spans } from '../spans'
import { ELAPSED_RESERVE_CELLS, shellElapsedReadingOf, shellRowHeadSpansOf } from './spawn-lines'

const TICK_MS = 1_000

export function ShellRowBlock(props: {
  shell: ShellCardItem
  cells: number
  now: number
}): React.ReactNode {
  const running = props.shell.tone === EShellTone.Running
  const head = useMemo(
    () => shellRowHeadSpansOf({ shell: props.shell, now: props.now, cells: props.cells }),
    [props.shell, props.now, props.cells],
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
        shellElapsedReadingOf({ shell: latest.current.shell, now }).padEnd(ELAPSED_RESERVE_CELLS),
      ]
    }
    write(Date.now())
    return subscribeTicker({ intervalMs: TICK_MS, onTick: write })
  }, [running, props.shell])

  return (
    <box flexDirection="column" flexShrink={0}>
      <text wrapMode="none" width={props.cells} flexShrink={0}>
        <Spans spans={head} />
      </text>
    </box>
  )
}
