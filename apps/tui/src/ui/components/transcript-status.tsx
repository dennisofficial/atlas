import React from 'react'

import {
  isWaiting,
  NOTHING_IN_BACKGROUND,
  waitStartedAt,
  type BackgroundWork,
} from '@dltech/atlas-client/crew'
import { settledAtOf, type RunAttention } from '@dltech/atlas-client/transcript'
import type { PendingRow, TranscriptModel } from '../../store'
import type { PodStartSignal } from '../pod-start-signal'
import type { TurnClock } from '../turn-clock'
import { turnSummaryOf } from '../turn-summary'
import { PendingBlock } from './blocks/pending-block'
import { RunAttentionSection } from './blocks/run-attention-section'
import { RotatingLine, type Rotating } from './rotating-line'
import { EWorkingVerb, WaitingLine, WorkingLine } from './working-line'

const NOTHING_PENDING: readonly PendingRow[] = Object.freeze([])

export function TranscriptStatus(props: {
  model: TranscriptModel
  turn: TurnClock
  width: number
  now: number
  cwd: string
  rotating?: Rotating | null | undefined
  attention?: RunAttention | null | undefined
  accountLabel?: string | undefined
  onRetry?: (() => void) | undefined
  onDismiss?: (() => void) | undefined
  onResume?: (() => void) | undefined
  disconnected?: boolean | undefined
  stale?: boolean | undefined
  reconnecting?: boolean | undefined
  waking?: boolean | undefined
  updating?: string | undefined
  waitingForSandbox?: boolean | undefined
  podStart?: PodStartSignal | undefined
  sandboxSince?: string | null | undefined
  lastSeenAt?: number | null | undefined
  onReconnect?: (() => void) | undefined
  reconnectingSince?: number | null | undefined
  background?: BackgroundWork | undefined
  waitingSince?: number | null | undefined
  pending?: readonly PendingRow[] | undefined
}): React.ReactNode {
  const { model, turn } = props
  const live = React.useMemo(
    () =>
      turnSummaryOf({ entries: model.entries, index: model.entries.length, cwd: props.cwd }).live,
    [model.entries, props.cwd],
  )

  return (
    <>
      <RunAttentionSection
        model={model}
        turn={turn}
        width={props.width}
        attention={props.attention ?? null}
        accountLabel={props.accountLabel}
        onRetry={props.onRetry}
        onDismiss={props.onDismiss}
        onResume={props.onResume}
      />

      {model.failure === null && props.rotating !== null && props.rotating !== undefined ? (
        <box flexDirection="row" marginTop={1} marginBottom={1}>
          <RotatingLine rotating={props.rotating} now={props.now} />
        </box>
      ) : model.failure === null && props.disconnected === true ? (
        <box flexDirection="row" marginTop={1} marginBottom={1}>
          <WorkingLine
            elapsedMs={0}
            outputTokens={0}
            interrupting={false}
            verb={EWorkingVerb.Disconnected}
            {...(props.lastSeenAt === undefined ? {} : { lastSeenAt: props.lastSeenAt })}
            {...(props.onReconnect === undefined ? {} : { onReconnect: props.onReconnect })}
          />
        </box>
      ) : model.failure === null && model.streaming && turn.startedAt !== null ? (
        <box flexDirection="row" marginTop={1} marginBottom={1}>
          <WorkingLine
            elapsedMs={props.now - turn.startedAt}
            outputTokens={turn.outputTokens}
            interrupting={turn.interrupting}
            verb={
              props.waitingForSandbox === true
                ? EWorkingVerb.WaitingForSandbox
                : props.waking === true
                  ? EWorkingVerb.Waking
                  : props.reconnecting === true
                    ? EWorkingVerb.Reconnecting
                    : turn.reasoning
                      ? EWorkingVerb.Thinking
                      : EWorkingVerb.Working
            }
            {...(props.updating === undefined ? {} : { reconnectingAs: props.updating })}
            {...(props.podStart === undefined ? {} : { podStart: props.podStart })}
            sandboxSince={props.sandboxSince ?? null}
            retry={turn.retry}
            live={live}
          />
        </box>
      ) : props.reconnecting === true && props.stale !== true ? (
        <box flexDirection="row" marginTop={1} marginBottom={1}>
          <WorkingLine
            elapsedMs={0}
            outputTokens={0}
            interrupting={false}
            verb={EWorkingVerb.Reconnecting}
            {...(props.updating === undefined ? {} : { reconnectingAs: props.updating })}
            since={props.reconnectingSince ?? null}
          />
        </box>
      ) : (
        <WaitingLine
          work={props.background ?? NOTHING_IN_BACKGROUND}
          since={
            isWaiting(props.background ?? NOTHING_IN_BACKGROUND)
              ? waitStartedAt({
                  settledAt: settledAtOf(model.entries),
                  held: props.waitingSince ?? null,
                })
              : null
          }
        />
      )}

      <PendingBlock rows={props.pending ?? NOTHING_PENDING} width={props.width} />
    </>
  )
}
