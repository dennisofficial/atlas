'use client'

import { useCallback, useMemo, useRef, type ReactNode } from 'react'
import { CirclePauseIcon } from 'lucide-react'

import { isWaiting, type BackgroundWork } from '@dltech/atlas-client/crew'
import { bootViewAt } from '@dltech/atlas-client/session'
import { railJumpKeysOf, type RailPromptMark } from '@dltech/atlas-client/stream'
import { railFocusOf, type PodStartFacts } from '@dltech/atlas-client/transcript'
import { SandboxBoot } from '@dltech/atlas-ui/ai/sandbox-boot'
import { Chat, ChatItem, type ChatHandle, type ChatRailApi } from '@dltech/atlas-ui/ai/chat'
import { TranscriptRail } from '@dltech/atlas-ui/ai/transcript-rail'
import { RunFailedMarker } from '@dltech/atlas-ui/ai/run-failed-marker'
import { Trace, TraceIcon, TraceLine, TraceTitle } from '@dltech/atlas-ui/components/trace'
import type { PodStatus } from '@dltech/atlas-wire/web'

import { useSessionUser } from '@/features/settings/session/use-session-identity'
import { requestPodWake } from '@/features/sessions/data/use-pod-power'
import type { QueuedTranscript } from '@/features/sessions/data/queued-transcript'

import { bootTimelineOf, EBootEntryKind, type BootEntry } from './data/boot-timeline'
import type { BootView } from './data/boot-view'
import type { TranscriptRow } from './data/transcript'
import { isLiveTurn } from './data/is-live-turn'
import { railMarkPositionsOf } from './data/rail-positions'
import { ETurnKind, lastTurnEndedAt, turnsOf, type Turn } from './data/transcript-turns'
import { useTranscriptNow } from './data/use-transcript-now'
import { useNowEvery } from './data/use-now'
import { useThreadPanel } from './panel/thread-panel-context'
import { sandboxBootPropsOf } from './sandbox-boot-props'
import { BackgroundWaitLine } from './transcript/background-wait-line'
import { RepairCard, type RepairCardProps } from './transcript/repair-card'
import { RunFailureCard, type RunFailureCardProps } from './transcript/run-failure-card'
import { QueuedRowItem } from './transcript/queued-row'
import {
  TurnView,
  type TranscriptRewind,
  type TranscriptSummarise,
} from './transcript/transcript-turn'
import type { TranscriptResume } from './transcript/stopped-line'
import { ToolPictureSessionProvider } from './transcript/tool-picture-session'
import { GalleryTurn, TranscriptGallery } from './transcript/transcript-gallery'

export type { TranscriptResume, TranscriptRewind, TranscriptSummarise }

const BOOT_TICK_MS = 100

const JUMP_RETRY_FRAMES = 20

const chatKeyOf = (turn: Turn): string =>
  turn.kind === ETurnKind.User && turn.item.clientId !== undefined ? turn.item.clientId : turn.id

function ParkedLine() {
  return (
    <Trace>
      <TraceLine>
        <TraceIcon>
          <CirclePauseIcon />
        </TraceIcon>
        <TraceTitle>Sandbox parked</TraceTitle>
      </TraceLine>
    </Trace>
  )
}

function TickingSandboxBoot({ view, onRetry }: { view: BootView; onRetry?: () => void }) {
  const { startedAtMs } = view
  const now = useNowEvery({
    enabled: startedAtMs !== undefined,
    tickMs: BOOT_TICK_MS,
  })
  return (
    <SandboxBoot
      {...sandboxBootPropsOf(bootViewAt({ view, now }))}
      {...(onRetry ? { onRetry } : {})}
    />
  )
}

function BootEntryItem({ entry, onRetry }: { entry: BootEntry; onRetry: () => void }) {
  return (
    <ChatItem id={entry.id}>
      {entry.kind === EBootEntryKind.Parked ? (
        <ParkedLine />
      ) : entry.live ? (
        <TickingSandboxBoot view={entry.view} onRetry={onRetry} />
      ) : (
        <SandboxBoot {...sandboxBootPropsOf(entry.view)} onRetry={onRetry} />
      )}
    </ChatItem>
  )
}

export function ThreadTranscript({
  sessionId,
  items,
  failureCard,
  repairCard,
  failedLabel,
  pod,
  podStart,
  working,
  waking = false,
  turnStartedAt,
  background,
  onRetryBoot,
  rewind,
  summarise,
  resume,
  boot: sessionBoot,
  queued,
  onLoadOlder,
  topInset,
  onOpenPodSize,
  lastSentClientId,
  workHint,
  marks = [],
  onRevealMark,
}: {
  sessionId: string
  items: readonly TranscriptRow[]
  marks?: readonly RailPromptMark[]
  onRevealMark?: ((mark: RailPromptMark) => Promise<void>) | undefined
  failureCard: RunFailureCardProps | null
  repairCard?: RepairCardProps | null
  failedLabel: string | null
  pod: PodStatus | null
  podStart: PodStartFacts
  working: boolean
  waking?: boolean
  turnStartedAt?: string | undefined
  /** What the session left running: a live row while the turn is over and it is still out there. */
  background: BackgroundWork
  onRetryBoot: () => void
  rewind: TranscriptRewind | null
  summarise: TranscriptSummarise | null
  resume?: TranscriptResume | null
  onOpenPodSize?: (() => void) | undefined
  boot?: BootView | null
  queued?: QueuedTranscript
  onLoadOlder?: () => Promise<number>
  lastSentClientId?: string | null
  workHint?: string | undefined
  topInset?: string
}) {
  const { user } = useSessionUser()
  const now = useTranscriptNow({ items, working })
  const handleRetryWake = useCallback(() => {
    void requestPodWake(sessionId).catch(() => undefined)
  }, [sessionId])
  const { openChanges, openAgent } = useThreadPanel()
  const turns = useMemo(
    () => turnsOf({ items, working, waking, turnStartedAt }),
    [items, working, waking, turnStartedAt],
  )
  const markByKey = useMemo(() => new Map(marks.map((mark) => [mark.key, mark])), [marks])
  const railPositions = useRef<{ key: string; positions: number[] }>({ key: '', positions: [] })
  const chatRef = useRef<ChatHandle | null>(null)
  const handleJumpMark = async (args: { rail: ChatRailApi; key: string }): Promise<void> => {
    const mark = markByKey.get(args.key)
    if (mark !== undefined && !mark.loaded) await onRevealMark?.(mark)
    const candidates = railJumpKeysOf({ marks, key: args.key })
    let frames = 0
    const attempt = (): void => {
      if (candidates.some((candidate) => args.rail.jumpToId(candidate))) return
      frames += 1
      if (frames < JUMP_RETRY_FRAMES) requestAnimationFrame(attempt)
    }
    attempt()
  }
  const renderRail =
    marks.length === 0
      ? undefined
      : (rail: ChatRailApi) => {
          const ids = marks.map((mark) => mark.key)
          const offsets = rail.offsetsOf(ids)
          const total = rail.scrollSizeOf()
          const cache = railPositions.current
          const key = `${total}:${ids.length}:${offsets[0] ?? 'none'}:${offsets[offsets.length - 1] ?? 'none'}`
          if (cache.key !== key) {
            const positions = railMarkPositionsOf({ offsets, total })
            railPositions.current = { key, positions }
          }
          return (
            <TranscriptRail
              marks={marks}
              positions={railPositions.current.positions}
              focus={railFocusOf({
                offsets: offsets.map((offset) => offset ?? 0),
                anchor: rail.anchor,
              }).map((value, index) => (offsets[index] === null ? 0 : value))}
              onJump={(key) => void handleJumpMark({ rail, key })}
              {...(topInset === undefined ? {} : { topInset })}
            />
          )
        }
  const settledAt = useMemo(() => lastTurnEndedAt(turns), [turns])
  const boot = useMemo(() => bootTimelineOf({ turns, pod, now: 0 }), [turns, pod])
  const userName = user?.name
  const actions = useMemo(
    () => ({
      rewind,
      summarise,
      resume: resume ?? null,
      openChanges,
      openAgent,
      openPodSize: onOpenPodSize ?? null,
      podStart,
      retryWake: handleRetryWake,
      workHint,
    }),
    [
      rewind,
      summarise,
      resume,
      openChanges,
      openAgent,
      onOpenPodSize,
      podStart,
      handleRetryWake,
      workHint,
    ],
  )
  const bootAfter = (index: number): ReactNode[] =>
    boot
      .filter((entry) => entry.afterIndex === index)
      .map((entry) => <BootEntryItem key={entry.id} entry={entry} onRetry={onRetryBoot} />)
  const fixedItemCount =
    (sessionBoot == null ? 0 : 1) + boot.filter((entry) => entry.afterIndex === -1).length
  return (
    <ToolPictureSessionProvider value={sessionId}>
      <TranscriptGallery sessionId={sessionId} turns={turns} chatRef={chatRef}>
        <Chat
          ref={chatRef}
          topInset={topInset}
          jumpKey={lastSentClientId}
          fixedItemCount={fixedItemCount}
          {...(onLoadOlder === undefined ? {} : { onLoadOlder })}
          {...(renderRail === undefined ? {} : { renderRail })}
        >
          {sessionBoot === undefined || sessionBoot === null ? null : (
            <ChatItem key="session-boot" id="session-boot">
              <TickingSandboxBoot view={sessionBoot} onRetry={onRetryBoot} />
            </ChatItem>
          )}
          {bootAfter(-1)}
          {turns.flatMap((turn, index) => [
            <ChatItem key={chatKeyOf(turn)} id={turn.id}>
              <GalleryTurn turnId={turn.id}>
                <TurnView
                  turn={turn}
                  now={isLiveTurn(turn) || turn.kind === ETurnKind.Notice ? now : 0}
                  userName={userName}
                  actions={actions}
                />
              </GalleryTurn>
            </ChatItem>,
            ...bootAfter(index),
          ])}
          {repairCard === undefined || repairCard === null ? null : (
            <ChatItem id="turn-failure">
              <RepairCard {...repairCard} />
            </ChatItem>
          )}
          {failureCard !== null ? (
            <ChatItem id="turn-failure">
              <RunFailureCard {...failureCard} />
            </ChatItem>
          ) : failedLabel === null ? null : (
            <ChatItem id="turn-failure">
              <RunFailedMarker label={failedLabel} />
            </ChatItem>
          )}
          {working || !isWaiting(background) ? null : (
            <ChatItem id="background-wait">
              <BackgroundWaitLine work={background} settledAt={settledAt} />
            </ChatItem>
          )}
          {queued === undefined
            ? null
            : queued.rows.map((row) => (
                <ChatItem key={row.id} id={row.id}>
                  <QueuedRowItem
                    row={row}
                    now={now}
                    userName={userName}
                    actions={actions}
                    waitLabel={queued.waitLabel}
                    onEdit={queued.onEdit}
                    onRemove={queued.onRemove}
                    onRetry={queued.onRetry}
                  />
                </ChatItem>
              ))}
        </Chat>
      </TranscriptGallery>
    </ToolPictureSessionProvider>
  )
}
