import React from 'react'

import { backgroundWaitLabel, type BackgroundWork } from '@dltech/atlas-client/crew'
import { POD_START_FAILED_TITLE, podStartFailedBodyOf } from '@dltech/atlas-client/transcript'
import { sandboxWaitLabelOf } from '@dltech/atlas-client/stream'
import { EPodPowerPhase } from '@dltech/atlas-core'
import { useClickRegion } from '../hooks/use-click-region'
import { EKeyGroup, EKeyLayer, useKeyBindings } from '../keys'
import { type PodStartSignal, REPLACE_POD_HINT } from '../pod-start-signal'
import { retryLabel, type RetryWait } from '../retry-countdown'
import { formatElapsed, formatTokens, glyph, theme } from '../theme'
import { lowerFirst } from '../turn-summary'
import { ShimmerLine, SpinnerGlyph } from './shimmer-line'

export enum EWorkingVerb {
  Working = 'Working',
  Thinking = 'Thinking',
  Compacting = 'Compacting',
  Reconnecting = 'Reconnecting',
  Waking = 'Waking the pod',
  WaitingForSandbox = 'Waiting for the sandbox to start',
  Disconnected = 'Disconnected',
}

const INTERRUPTING = 'Interrupting…'

const sentenceCase = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)

const lastSeenLabel = (at: number): string =>
  new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

export function WorkingLine(props: {
  elapsedMs: number
  outputTokens: number
  interrupting: boolean
  verb?: EWorkingVerb | undefined
  retry?: RetryWait | null | undefined
  onReconnect?: (() => void) | undefined
  lastSeenAt?: number | null | undefined
  /** When the reconnect began, held above this mount. See `WaitingLine`'s `since`. */
  since?: number | null | undefined
  sandboxSince?: string | null | undefined
  podStart?: PodStartSignal | undefined
  reconnectingAs?: string | undefined
  live?: string | null | undefined
}): React.ReactNode {
  const { retry } = props
  const onReconnect = props.verb === EWorkingVerb.Disconnected ? props.onReconnect : undefined
  useKeyBindings(
    onReconnect === undefined
      ? []
      : [
          {
            chord: 'ctrl+r',
            hint: 'reconnect',
            layer: EKeyLayer.Block,
            group: EKeyGroup.Turn,
            run: onReconnect,
          },
        ],
  )
  const reconnect = useClickRegion(
    props.verb === EWorkingVerb.Disconnected ? props.onReconnect : undefined,
  )

  if (retry !== null && retry !== undefined && !props.interrupting) {
    return (
      <box flexDirection="column">
        <ShimmerLine label={retryLabel({ retry, now: Date.now() })} base={theme.error} />
      </box>
    )
  }

  const verb = props.verb ?? EWorkingVerb.Working

  if (verb === EWorkingVerb.Disconnected) {
    return (
      <box flexDirection="column">
        <text
          {...reconnect.handlers}
          {...(reconnect.hovered ? { backgroundColor: theme.hoverBg } : {})}
        >
          <span fg={theme.warn}>○ disconnected</span>
          {props.lastSeenAt === null || props.lastSeenAt === undefined ? null : (
            <span
              fg={theme.dim}
            >{`   transcript last seen ${lastSeenLabel(props.lastSeenAt)}`}</span>
          )}
          {props.onReconnect === undefined ? null : (
            <>
              <span fg={theme.dim}>{'   '}</span>
              <span fg={theme.accent}>{`${glyph.retry} ctrl+r`}</span>
              <span fg={reconnect.hovered ? theme.hover : theme.hint}> reconnect</span>
            </>
          )}
        </text>
      </box>
    )
  }

  if (verb === EWorkingVerb.Reconnecting) {
    const since = props.since ?? null
    const doing = sentenceCase(props.reconnectingAs ?? EWorkingVerb.Reconnecting)
    const label =
      since === null
        ? `${doing} for ${formatElapsed(props.elapsedMs)}`
        : (): string => `${doing} for ${formatElapsed(Math.max(0, Date.now() - since))}`
    return (
      <box flexDirection="column">
        <ShimmerLine label={label} base={theme.warn} />
      </box>
    )
  }

  if (verb === EWorkingVerb.Waking) {
    const pod = props.podStart?.pod
    if (pod?.phase === EPodPowerPhase.Failed) {
      return (
        <box flexDirection="column">
          <text wrapMode="none" flexShrink={0}>
            <span fg={theme.error}>{POD_START_FAILED_TITLE}</span>
          </text>
          <text wrapMode="none" flexShrink={0}>
            <span fg={theme.hint}>{podStartFailedBodyOf(pod.sandboxReason)}</span>
          </text>
        </box>
      )
    }
    const startLine = props.podStart?.startLine
    return (
      <box flexDirection="column">
        <ShimmerLine
          label={`Waking the pod for ${formatElapsed(props.elapsedMs)}`}
          base={theme.warn}
        />
        {startLine === undefined ? null : (
          <text wrapMode="word" flexShrink={0}>
            <span fg={theme.hint}>{startLine}</span>
          </text>
        )}
        {props.podStart?.replacePod === true ? (
          <text wrapMode="none" flexShrink={0}>
            <span fg={theme.hint}>{REPLACE_POD_HINT}</span>
          </text>
        ) : null}
      </box>
    )
  }

  if (verb === EWorkingVerb.WaitingForSandbox) {
    const since = props.sandboxSince ?? null
    const label =
      since === null ? verb : (): string => sandboxWaitLabelOf({ since, now: Date.now() })
    return (
      <box flexDirection="column">
        <ShimmerLine label={label} base={theme.warn} />
      </box>
    )
  }

  if (props.interrupting) {
    return (
      <box flexDirection="column">
        <text fg={theme.dim}>
          <SpinnerGlyph fg={theme.accent} />
          {` ${INTERRUPTING}`}
        </text>
      </box>
    )
  }

  const tokens = props.outputTokens > 0 ? `↓ ${formatTokens(props.outputTokens)} tokens   ` : ''
  const live = props.live ?? null
  const doing =
    live === null || live.toLowerCase() === verb.toLowerCase() ? '' : `, ${lowerFirst(live)}`
  const label = `${verb} for ${formatElapsed(props.elapsedMs)}${doing} (${tokens}esc to interrupt)`

  return (
    <box flexDirection="column">
      <ShimmerLine label={label} />
    </box>
  )
}

/**
 * The complement of the working line, and never shown beside it: the turn has settled, but what it
 * started has not, so the transcript keeps a live row rather than looking finished while it isn't.
 *
 * `since` is when the wait began and is held by whoever outlives this line, because the transcript
 * unmounts whenever the operator opens a sub-agent: measured here, the reading would restart from
 * the moment they walked back in. The label is a function the shimmer resolves on every paint, so
 * the wait counts up on the shared ticker while nothing above re-renders — a settled turn ticks no
 * clock of its own.
 */
export function WaitingLine(props: {
  work: BackgroundWork
  since?: number | null
}): React.ReactNode {
  const since = props.since ?? null
  const label = (): string | null =>
    backgroundWaitLabel({
      work: props.work,
      ...(since === null ? {} : { waitedMs: Math.max(0, Date.now() - since) }),
    })
  if (label() === null) return null

  return (
    <box flexDirection="row" marginTop={1} marginBottom={1}>
      <ShimmerLine label={() => label() ?? ''} />
    </box>
  )
}
