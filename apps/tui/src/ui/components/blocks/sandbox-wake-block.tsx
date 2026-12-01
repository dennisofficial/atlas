import { type SandboxWakeEntry, wakeEntryLabelOf } from '@dltech/atlas-client/transcript'
import { ESandboxWakeState } from '@dltech/atlas-core'
import React from 'react'

import { useShimmerClock } from '../../hooks/use-shimmer-clock'
import { theme, TRANSCRIPT_INSET } from '../../theme'
import { SpinnerGlyph } from '../shimmer-line'
import { NoticeBlock } from './notice-block'

const REPORT_HINT = '↵ report'

const NARROWEST_BAND = 24

const TICK_MS = 1_000

const bodyOf = (entry: SandboxWakeEntry): string =>
  [entry.reason, entry.report].filter((part) => part !== undefined && part !== '').join('\n\n')

export function SandboxWakeBlock(props: {
  entry: SandboxWakeEntry
  width: number
  expanded: boolean
  onToggle?: () => void
}): React.ReactNode {
  const { entry } = props
  const waking = entry.state === ESandboxWakeState.Waking
  const now = useShimmerClock({ active: waking, intervalMs: TICK_MS })
  if (waking) {
    return (
      <box flexDirection="row" marginBottom={1} flexShrink={0}>
        <text wrapMode="none" width={Math.max(NARROWEST_BAND, props.width - TRANSCRIPT_INSET)}>
          <SpinnerGlyph fg={theme.warn} />{' '}
          <span fg={theme.meta}>{wakeEntryLabelOf({ entry, now })}</span>
        </text>
      </box>
    )
  }
  return (
    <NoticeBlock
      text={entry.text}
      body={bodyOf(entry)}
      failed={entry.state === ESandboxWakeState.Failed}
      attention={entry.state === ESandboxWakeState.Interrupted}
      width={props.width}
      openHint={REPORT_HINT}
      expanded={props.expanded}
      {...(props.onToggle === undefined ? {} : { onToggle: props.onToggle })}
    />
  )
}
