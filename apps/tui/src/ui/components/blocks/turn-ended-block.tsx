import React from 'react'

import { failuresLabelOf, type WorkSegmentSummary } from '@dltech/atlas-client/transcript'

import { formatClockTime, formatElapsed, formatTokens, glyph, theme } from '../../theme'
import { lowerFirst } from '../../turn-summary'

const STOPPED = 'Stopped after'

const WORKED = 'Worked for'

const THOUGHT = 'Thought'

const actionsSuffix = (summary: WorkSegmentSummary | undefined): string => {
  const actions = summary?.actions ?? ''
  if (actions === '' || actions === THOUGHT) return ''
  return `, ${lowerFirst(actions)}`
}

export function TurnEndedBlock(props: {
  durationMs: number
  outputTokens: number
  endedAt: string
  interrupted: boolean
  summary?: WorkSegmentSummary | undefined
}): React.ReactNode {
  const verb = props.interrupted ? STOPPED : WORKED
  const tokens = props.outputTokens > 0 ? ` (↓ ${formatTokens(props.outputTokens)} tokens)` : ''
  const at = formatClockTime(props.endedAt)
  const failures = props.summary?.failures ?? 0

  return (
    <box flexDirection="row" marginBottom={1} flexShrink={0}>
      <text fg={theme.dim}>
        <span fg={theme.dim}>{glyph.thinking}</span>{' '}
        {`${verb} ${formatElapsed(props.durationMs)}${actionsSuffix(props.summary)}${tokens}${at === '' ? '' : ` at ${at}`}`}
        {failures > 0 ? (
          <span fg={theme.error}>{`   ${glyph.failed} ${failuresLabelOf(failures)}`}</span>
        ) : null}
      </text>
    </box>
  )
}
