import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import type { ScrollBoxRenderable } from '@opentui/core'

import type { RecordEvent } from '@dltech/atlas-core'
import type { RailPromptMark } from '@dltech/atlas-client/stream'
import {
  type RunAttention,
  type SignInEntry,
  type SpawnItem,
} from '@dltech/atlas-client/transcript'
import { EEntryKind, type PendingRow, type TranscriptModel } from '../../store'
import { EFoldRowKind, foldedRowsOf, type FoldRow } from '../../store/turn-folds'
import { spawnDisplayEntriesOf, ESpawnDisplayKind } from './blocks/spawn-entries'
import type { BackgroundWork } from '@dltech/atlas-client/crew'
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
import type { OpenedInjections } from './blocks/system-context-expansion'
import type { OpenedSubsets } from './blocks/tool-run-expansion'
import { JumpToBottom, UNSEEN_ANCHOR_ID } from './new-divider'
import { mountedEntriesOf, type TranscriptRow } from './transcript-entries'
import { TranscriptRail, RAIL_WIDTH } from './transcript-rail'
import { PeekLine } from './peek-line'
import type { RetryWait } from '../retry-countdown'
import { IDLE_TURN, type TurnClock } from '../turn-clock'
import type { Rotating } from './rotating-line'
import { TranscriptStatus } from './transcript-status'

export type { RetryWait }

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
  spawnOpen?: ReadonlyMap<string, boolean>
  onToggleSpawn?: (key: string, open: boolean) => void
  onNearTop?: () => void
  marks?: readonly RailPromptMark[]
  onLoadThrough?: (seq: number) => Promise<number>
  spawns?: readonly SpawnItem[]
  events?: readonly RecordEvent[]
  docked?: readonly SpawnItem[]
  landedIds?: ReadonlySet<string>
  onOpenAgent?: (agentId: string) => void
}): React.ReactNode {
  useAppearance()
  const { model } = props
  const turn = props.turn ?? IDLE_TURN
  const anchorKey = props.anchorKey ?? null
  const displays = useMemo(
    () =>
      spawnDisplayEntriesOf({
        entries: model.entries,
        spawns: props.spawns ?? [],
        ...(props.events === undefined ? {} : { events: props.events }),
        ...(props.docked === undefined ? {} : { docked: props.docked }),
        ...(props.landedIds === undefined ? {} : { landedIds: props.landedIds }),
      }),
    [model.entries, props.spawns, props.events, props.docked, props.landedIds],
  )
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

  const folded = useMemo(
    () =>
      foldedRowsOf<TranscriptRow>({
        rows: displays,
        entryOf: (row) => (row.kind === ESpawnDisplayKind.Entry ? row.entry : undefined),
        rowOf: (entry) => ({ kind: ESpawnDisplayKind.Entry, key: entry.key, entry }),
        running: model.streaming,
        openFolds: opened,
        foldRowOf: (fold, open): FoldRow => ({
          kind: EFoldRowKind.Fold,
          key: fold.id,
          label: fold.label,
          open,
          files: fold.span.files,
        }),
      }),
    [displays, model.streaming, opened],
  )
  const anchorIndex = folded.findIndex((entry) => entry.key === anchorKey)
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
    entries: folded,
    scroller,
    anchorIndex,
    width: props.width,
    ...(props.onNearTop === undefined ? {} : { onNearTop: props.onNearTop }),
  })

  const firstKey = useRef<string | null>(null)
  React.useLayoutEffect(() => {
    const first = folded[0]?.key ?? null
    const previous = firstKey.current
    firstKey.current = first
    if (previous === null || first === previous) return

    const box = scroller.current
    if (box === null) return
    windowing.pinToKey({ key: previous, offset: box.scrollTop })
  }, [folded, windowing])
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

  const [ownSpawnOpen, setOwnSpawnOpen] = useState<ReadonlyMap<string, boolean>>(
    () => new Map<string, boolean>(),
  )
  const handleOwnSpawnToggle = useCallback((key: string, open: boolean) => {
    setOwnSpawnOpen((current) => {
      const next = new Map(current)
      next.set(key, open)
      return next
    })
  }, [])
  const spawnOpen = props.spawnOpen ?? ownSpawnOpen
  const handleToggleSpawn = props.onToggleSpawn ?? handleOwnSpawnToggle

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
    entries: folded,
    sections: windowing.sections,
    width: bodyWidth,
    anchorIndex,
    opened,
    openedSubsets,
    openedInjections,
    onToggle: handleToggle,
    spawnOpen,
    onToggleSpawn: handleToggleSpawn,
    ...(props.onBeginSignIn === undefined ? {} : { onBeginSignIn: props.onBeginSignIn }),
    cwd: props.cwd,
    now: props.now,
    ...(props.onOpenAgent === undefined ? {} : { onOpenAgent: props.onOpenAgent }),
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

          <TranscriptStatus
            model={model}
            turn={turn}
            width={bodyWidth}
            now={props.now}
            rotating={props.rotating}
            attention={props.attention}
            accountLabel={props.accountLabel}
            onRetry={props.onRetry}
            onDismiss={props.onDismissFailure}
            onResume={props.onResume}
            disconnected={props.disconnected}
            stale={props.stale}
            reconnecting={props.reconnecting}
            waking={props.waking}
            updating={props.updating}
            waitingForSandbox={props.waitingForSandbox}
            podStart={props.podStart}
            sandboxSince={props.sandboxSince}
            lastSeenAt={props.lastSeenAt}
            onReconnect={props.onReconnect}
            reconnectingSince={props.reconnectingSince}
            background={props.background}
            waitingSince={props.waitingSince}
            pending={props.pending}
          />
        </scrollbox>
      </box>

      {viewport.tailing ? null : (
        <JumpToBottom width={props.width} onJump={follow.handleJumpToBottom} />
      )}
    </box>
  )
}

export const Transcript = React.memo(DerivedTranscript)
