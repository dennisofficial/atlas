'use client'

import { useCallback, useMemo, useRef, useState } from 'react'

import { bootViewAt, type BootView } from '@dltech/atlas-client/session'
import { railJumpKeysOf, type RailPromptMark } from '@dltech/atlas-client/stream'
import { railFocusOf, type PodStartFacts } from '@dltech/atlas-client/transcript'
import { SandboxBoot } from '@dltech/atlas-ui/ai/sandbox-boot'
import { Chat, ChatItem, type ChatHandle, type ChatRailApi } from '@dltech/atlas-ui/ai/chat'
import { TranscriptRail } from '@dltech/atlas-ui/ai/transcript-rail'
import { RunFailedMarker } from '@dltech/atlas-ui/ai/run-failed-marker'

import { useSessionUser } from '@/features/settings/session/use-session-identity'
import { requestPodWake } from '@/features/sessions/data/use-pod-power'
import type { QueuedTranscript } from '@/features/sessions/data/queued-transcript'

import type { TranscriptRow } from './data/transcript'
import { backgroundFeedRunsOf, foldedRunOf } from './data/background-rows'
import { isLiveTurn } from './data/is-live-turn'
import { railMarkPositionsOf } from './data/rail-positions'
import { ETurnKind, turnsOf, type Turn } from './data/transcript-turns'
import { turnFoldsOf } from './data/turn-fold'
import {
  EMPTY_SPAWN_FEED,
  EFeedRow,
  feedRowsOf,
  type FeedRow,
  type SpawnFeed,
} from './data/transcript-spawn-feed'
import { useTranscriptNow } from './data/use-transcript-now'
import { useNowEvery } from './data/use-now'
import { useThreadPanel } from './panel/thread-panel-context'
import { sandboxBootPropsOf } from './sandbox-boot-props'
import { ChatHandleProvider } from './transcript/chat-handle-context'
import { BackgroundRunView } from './transcript/background-run'
import { RepairCard, type RepairCardProps } from './transcript/repair-card'
import { RunFailureCard, type RunFailureCardProps } from './transcript/run-failure-card'
import { QueuedRowItem } from './transcript/queued-row'
import { SpawnGroupView } from './transcript/transcript-agents'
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
const EMPTY_ANSWERS: ReadonlySet<string> = new Set()
const JUMP_RETRY_FRAMES = 20

const chatKeyOf = (turn: Turn): string =>
  turn.kind === ETurnKind.User && turn.item.clientId !== undefined ? turn.item.clientId : turn.id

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

export function ThreadTranscript({
  sessionId,
  items,
  spawns,
  answers = EMPTY_ANSWERS,
  failureCard,
  repairCard,
  failedLabel,
  podStart,
  working,
  waking = false,
  turnStartedAt,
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
  spawns?: SpawnFeed
  answers?: ReadonlySet<string>
  marks?: readonly RailPromptMark[]
  onRevealMark?: ((mark: RailPromptMark) => Promise<void>) | undefined
  failureCard: RunFailureCardProps | null
  repairCard?: RepairCardProps | null
  failedLabel: string | null
  podStart: PodStartFacts
  working: boolean
  waking?: boolean
  turnStartedAt?: string | undefined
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
  const feed = spawns ?? EMPTY_SPAWN_FEED
  const now = useTranscriptNow({
    items,
    working,
    spawns: feed.spawns,
    shells: feed.shells?.docked,
  })
  const handleRetryWake = useCallback(() => {
    void requestPodWake(sessionId).catch(() => undefined)
  }, [sessionId])
  const { openChanges, openAgent } = useThreadPanel()
  const turns = useMemo(
    () => turnsOf({ items, working, waking, turnStartedAt }),
    [items, working, waking, turnStartedAt],
  )
  const feedRows = useMemo(() => feedRowsOf({ turns, feed }), [turns, feed])
  const runs = useMemo(
    () => backgroundFeedRunsOf({ rows: feedRows, answers, running: working }),
    [feedRows, answers, working],
  )
  const folds = useMemo(() => turnFoldsOf(turns), [turns])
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
  const userName = user?.name
  const [openRuns, setOpenRuns] = useState<ReadonlySet<string>>(new Set())
  const handleToggleRun = useCallback((id: string) => {
    setOpenRuns((held) => {
      const next = new Set(held)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])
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
  const fixedItemCount = sessionBoot == null ? 0 : 1
  const renderFeedRow = (args: { row: FeedRow; expanded?: boolean }) => {
    const { row } = args
    if (row.kind !== EFeedRow.Turn) {
      return (
        <ChatItem key={row.id} id={row.id}>
          <SpawnGroupView members={row.members} now={now} onOpenAgent={actions.openAgent} />
        </ChatItem>
      )
    }
    return (
      <ChatItem key={chatKeyOf(row.turn)} id={row.turn.id}>
        <GalleryTurn turnId={row.turn.id}>
          <TurnView
            turn={row.turn}
            fold={folds.get(row.turn.id) ?? null}
            now={isLiveTurn(row.turn) || row.turn.kind === ETurnKind.Notice ? now : 0}
            userName={userName}
            actions={actions}
            {...(args.expanded === undefined ? {} : { expanded: args.expanded })}
          />
        </GalleryTurn>
      </ChatItem>
    )
  }
  return (
    <ToolPictureSessionProvider value={sessionId}>
      <TranscriptGallery sessionId={sessionId} turns={turns} chatRef={chatRef}>
        <ChatHandleProvider value={chatRef}>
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
            {runs.map((run) => {
              const folded = foldedRunOf(run)
              return folded === null
                ? run.rows.map((row) => renderFeedRow({ row }))
                : BackgroundRunView({
                    run: folded,
                    renderRow: renderFeedRow,
                    now,
                    onOpenAgent: actions.openAgent,
                    onOpenChanges: actions.openChanges,
                    resume: actions.resume,
                    ...(actions.workHint === undefined ? {} : { hint: actions.workHint }),
                    open: openRuns.has(run.id),
                    onToggle: () => handleToggleRun(run.id),
                  })
            })}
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
        </ChatHandleProvider>
      </TranscriptGallery>
    </ToolPictureSessionProvider>
  )
}
