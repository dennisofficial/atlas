import {
  EWakeRowTone,
  type PodStartFacts,
  type SandboxWakeEntry,
  wakeRowViewOf,
} from '@dltech/atlas-client/transcript'
import { EPodPowerPhase, ESandboxWakeState } from '@dltech/atlas-core'
import React from 'react'

import { useShimmerClock } from '../../hooks/use-shimmer-clock'
import { type PodStartSignal, REPLACE_POD_HINT, wakeActionHintOf } from '../../pod-start-signal'
import { theme, TRANSCRIPT_INSET } from '../../theme'
import { SpinnerGlyph } from '../shimmer-line'
import { NoticeBlock } from './notice-block'

const REPORT_HINT = '↵ report'

const NARROWEST_BAND = 24

const TICK_MS = 1_000

const NO_POD: PodStartFacts = {
  phase: undefined,
  sandboxReason: undefined,
  agent37Status: undefined,
}

const failedByProviderOf = (pod: PodStartFacts): boolean =>
  pod.phase === EPodPowerPhase.Failed && pod.sandboxReason !== undefined

export function SandboxWakeBlock(props: {
  entry: SandboxWakeEntry
  width: number
  expanded: boolean
  latest?: boolean
  podStart?: PodStartSignal
  onToggle?: () => void
}): React.ReactNode {
  const pod = props.podStart?.pod ?? NO_POD
  const working = props.entry.state === ESandboxWakeState.Waking && !failedByProviderOf(pod)
  const now = useShimmerClock({ active: working, intervalMs: TICK_MS })
  const row = wakeRowViewOf({
    entry: props.entry,
    latest: props.latest === true,
    pod,
    now,
  })
  if (row.working) {
    return (
      <box flexDirection="column" marginBottom={1} flexShrink={0}>
        <text
          wrapMode="none"
          width={Math.max(NARROWEST_BAND, props.width - TRANSCRIPT_INSET)}
          flexShrink={0}
        >
          <SpinnerGlyph fg={theme.warn} /> <span fg={theme.meta}>{row.title}</span>
        </text>
        {row.body === '' ? null : (
          <text wrapMode="word" width={Math.max(NARROWEST_BAND, props.width - TRANSCRIPT_INSET)}>
            <span fg={theme.hint}>{row.body}</span>
          </text>
        )}
        {row.replacePod ? (
          <text wrapMode="none" flexShrink={0}>
            <span fg={theme.hint}>{REPLACE_POD_HINT}</span>
          </text>
        ) : null}
      </box>
    )
  }
  return (
    <NoticeBlock
      text={row.title}
      note={row.body}
      body={row.report ?? ''}
      failed={row.tone === EWakeRowTone.Failed}
      attention={row.tone === EWakeRowTone.Attention}
      width={props.width}
      openHint={REPORT_HINT}
      actionHint={wakeActionHintOf({ row, retryHint: props.podStart?.retryHint ?? '' })}
      expanded={props.expanded}
      {...(props.onToggle === undefined ? {} : { onToggle: props.onToggle })}
    />
  )
}
