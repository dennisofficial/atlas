import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import type { ScrollBoxRenderable } from '@opentui/core'

import type { RailPromptMark } from '@dltech/atlas-client/stream'
import { settledAtOf, type RunAttention, type SignInEntry } from '@dltech/atlas-client/transcript'
import { EEntryKind, type PendingRow, type TranscriptModel } from '../../store'
import {
  isWaiting,
  NOTHING_IN_BACKGROUND,
  waitStartedAt,
  type BackgroundWork,
} from '@dltech/atlas-client/crew'
import { useAppearance } from '../hooks/use-appearance'
import { useEntryWindow } from '../hooks/use-entry-window'
import { useRailJump } from '../hooks/use-rail-jump'
import { useRailMarks } from '../hooks/use-rail-marks'
import { useTranscriptFollow } from '../hooks/use-transcript-follow'
import { useTranscriptRail } from '../hooks/use-transcript-rail'
import { useHiddenVerticalScrollbar } from '../hide-scrollbar'
import { TRANSCRIPT_PADDING } from '../theme'
import { useTranscriptViewport } from '../transcript-viewport-store'
import { applyPromptStepper } from '../transcript-rail-store'
import { applyTranscriptBounds } from '../viewport-rows-store'
import type { PodStartSignal } from '../pod-start-signal'
import { PendingBlock } from './blocks/pending-block'
import { RunAttentionSection } from './blocks/run-attention-section'
import type { OpenedInjections } from './blocks/system-context-expansion'
import type { OpenedSubsets } from './blocks/tool-run-expansion'
import { JumpToBottom, UNSEEN_ANCHOR_ID } from './new-divider'
import { mountedEntriesOf } from './transcript-entries'
import { TranscriptRail, RAIL_WIDTH } from './transcript-rail'
import { PeekLine } from './peek-line'
import type { RetryWait } from '../retry-countdown'
import { IDLE_TURN, type TurnClock } from '../turn-clock'
import { RotatingLine, type Rotating } from './rotating-line'
import { EWorkingVerb, WaitingLine, WorkingLine } from './working-line'

export type { RetryWait }

const NOTHING_PENDING: readonly PendingRow[] = Object.freeze([])

function DerivedTranscript(props: {
  model: TranscriptModel
  width: number
  now: number
  cwd: string
  turn?: TurnClock
  rotating?: Rotating | null
  cloudConnected?: boolean
  reconnecting?: boolean
  updating?: string
  waking?: boolean
  waitingForSandbox?: boolean
  podStart?: PodStartSignal
  sandboxSince?: string | null
  disconnected?: boolean
  stale?: boolean
  reconnectingSince?: number | null
  lastSeenAt?: number | null
  onReconnect?: () => void
  anchorKey?: string | null
  sends?: number
  pending?: readonly PendingRow[]
  background?: BackgroundWork
  waitingSince?: number | null
  accountLabel?: string
  attention?: RunAttention | null
  onRetry?: () => void
  onBeginSignIn?: (entry: SignInEntry) => void
  onDismissFailure?: () => void
  onResume?: () => void
  opened?: ReadonlySet<string>
  onToggle?: (key: string) => void
  onNearTop?: () => void
  marks?: readonly RailPromptMark[]
  onLoadThrough?: (seq: number) => Promise<number>
}): React.ReactNode {
  useAppearance()
  const { model } = props
  const turn = props.turn ?? IDLE_TURN
  const anchorKey = props.anchorKey ?? null
  const anchorIndex = model.entries.findIndex((entry) => entry.key === anchorKey)
  const peekKeys = useMemo(
    () =>
      new Set(
        model.entries
          .filter((entry) => entry.kind === EEntryKind.OperatorSaid)
          .map((entry) => entry.key),
      ),
    [model.entries],
  )
  const scroller = useRef<ScrollBoxRenderable | null>(null)
  const windowing = useEntryWindow({
    entries: model.entries,
    scroller,
    anchorIndex,
    width: props.width,
    ...(props.onNearTop === undefined ? {} : { onNearTop: props.onNearTop }),
  })

  const firstKey = useRef<string | null>(null)
  React.useLayoutEffect(() => {
    const first = model.entries[0]?.key ?? null
    const previous = firstKey.current
    firstKey.current = first
    if (previous === null || first === previous) return

    const box = scroller.current
    if (box === null) return
    windowing.pinToKey({ key: previous, offset: box.scrollTop })
  }, [model.entries, windowing])
  const railTick = useRef<() => void>(() => undefined)
  const follow = useTranscriptFollow({
    scroller,
    anchorId: anchorIndex >= 0 ? UNSEEN_ANCHOR_ID : null,
    sends: props.sends ?? 0,
    cloudConnected: props.cloudConnected ?? false,
    peekKeys,
    onTick: () => {
      windowing.handleTick()
      railTick.current()
    },
    ...(windowing.active ? { offsetOfKey: windowing.offsetOfKey } : {}),
  })
  const handleScroller = useHiddenVerticalScrollbar(follow.scroller)

  const marks = useRailMarks({ marks: props.marks, entries: model.entries })
  const railed = marks.length > 0
  const bodyWidth = railed ? Math.max(1, props.width - RAIL_WIDTH) : props.width
  const handleJumpMark = useRailJump({
    marks,
    jumpTo: follow.handleJumpTo,
    onLoadThrough: props.onLoadThrough,
  })
  const rail = useTranscriptRail({
    marks,
    scroller,
    ...(windowing.active ? { offsetsOf: windowing.offsetsOf } : {}),
    onJumpTo: handleJumpMark,
  })
  railTick.current = rail.handleTick

  useEffect(() => {
    applyPromptStepper(rail.handleStep)
    return () => applyPromptStepper(null)
  }, [rail.handleStep])

  useEffect(() => {
    const box = follow.scroller.current?.viewport
    applyTranscriptBounds({ top: box?.y ?? 0, rows: box?.height ?? 0 })
  })
  const viewport = useTranscriptViewport()
  const peeked = model.entries.find((entry) => entry.key === viewport.peekKey) ?? null

  const [ownOpened, setOwnOpened] = useState<ReadonlySet<string>>(() => new Set<string>())
  const handleOwnToggle = useCallback((key: string) => {
    setOwnOpened((current) => {
      const next = new Set(current)
      if (!next.delete(key)) next.add(key)
      return next
    })
  }, [])

  const opened = props.opened ?? ownOpened
  const handleToggle = props.onToggle ?? handleOwnToggle
  const openedSubsets = useMemo((): OpenedSubsets => new WeakMap(), [])
  const openedInjections = useMemo((): OpenedInjections => new WeakMap(), [])

  const peekLine =
    viewport.tailing || peeked === null ? null : (
      <PeekLine
        text={peeked.text}
        width={bodyWidth}
        onJumpTo={() => follow.handleJumpTo(peeked.key)}
      />
    )

  const mounted = mountedEntriesOf({
    entries: model.entries,
    sections: windowing.sections,
    width: bodyWidth,
    anchorIndex,
    opened,
    openedSubsets,
    openedInjections,
    onToggle: handleToggle,
    ...(props.onBeginSignIn === undefined ? {} : { onBeginSignIn: props.onBeginSignIn }),
    cwd: props.cwd,
    ...(props.podStart === undefined ? {} : { podStart: props.podStart }),
    faded: props.disconnected === true || props.stale === true,
  })

  return (
    <box flexDirection="column" flexGrow={1} flexShrink={1} flexBasis={0}>
      {peekLine}
      <box flexDirection="row" flexGrow={1} flexShrink={1} flexBasis={0}>
        {railed ? (
          <TranscriptRail
            ticks={rail.ticks}
            rows={rail.rows}
            width={props.width}
            onJumpTo={(key) => void handleJumpMark(key)}
          />
        ) : null}
        <scrollbox
          ref={handleScroller}
          flexGrow={1}
          flexShrink={1}
          flexBasis={0}
          focusable={false}
          stickyScroll
          stickyStart="bottom"
          viewportCulling
          contentOptions={{ paddingRight: TRANSCRIPT_PADDING }}
        >
          {mounted}

          <RunAttentionSection
            model={model}
            turn={turn}
            width={bodyWidth}
            attention={props.attention ?? null}
            accountLabel={props.accountLabel}
            onRetry={props.onRetry}
            onDismiss={props.onDismissFailure}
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
                      settledAt: settledAtOf(props.model.entries),
                      held: props.waitingSince ?? null,
                    })
                  : null
              }
            />
          )}

          <PendingBlock rows={props.pending ?? NOTHING_PENDING} width={bodyWidth} />
        </scrollbox>
      </box>

      {viewport.tailing ? null : (
        <JumpToBottom width={props.width} onJump={follow.handleJumpToBottom} />
      )}
    </box>
  )
}

export const Transcript = React.memo(DerivedTranscript)
