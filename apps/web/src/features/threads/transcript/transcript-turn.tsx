'use client'

import { memo } from 'react'
import { ZapIcon } from 'lucide-react'

import { isTeammateType } from '@dltech/atlas-core'
import { messageTimeOf, type PodStartFacts } from '@dltech/atlas-client/transcript'

import { RotationDivider } from '@/features/sessions/rotation-divider'

import { isSameTurn } from '../data/same-turn'
import type { TranscriptSummarise } from '../data/summarise'
import { turnFoldOf } from '../data/turn-fold'
import { ESegmentKind, ETurnKind, type AgentTurn, type Turn } from '../data/transcript-turns'
import { ReportMessage, ReportNotice, SpawnCard } from './transcript-agents'
import { TranscriptNotice } from './transcript-notice'
import { TranscriptRequest } from './transcript-request'
import { TranscriptSignIn } from './transcript-sign-in'
import type { TranscriptResume } from './stopped-line'
import { EndedTurnFold } from './ended-turn-fold'
import { SegmentView } from './transcript-segment'
import { UserTurnView, type QueuedTurnActions } from './transcript-user-turn'

export type TranscriptRewind = {
  points: ReadonlySet<string>
  onRewind: (picked: { eventId: string; text: string }) => void
}

export type { TranscriptSummarise }
export type { QueuedTurnActions }

export type TranscriptActions = {
  rewind: TranscriptRewind | null
  resume: TranscriptResume | null
  summarise: TranscriptSummarise | null
  openChanges: ((path: string) => void) | null
  openAgent: ((id: string) => void) | null
  openPodSize: (() => void) | null
  podStart: PodStartFacts
  retryWake: (() => void) | null
  workHint?: string | undefined
}

function FastMark({ className }: { className?: string }) {
  return (
    <span
      role="img"
      title="Ran in fast mode"
      className={className ?? 'text-muted-foreground'}
      aria-label="Ran in fast mode"
    >
      <ZapIcon className="size-3.5 fill-current" />
    </span>
  )
}

function AgentTurnView({
  turn,
  now,
  actions,
}: {
  turn: AgentTurn
  now: number
  actions: TranscriptActions
}) {
  const final = turn.segments.at(-1)
  const answer = final?.kind === ESegmentKind.Message && final.final ? final : null
  const body = answer === null ? turn.segments : turn.segments.slice(0, -1)
  const fold = turnFoldOf(turn)
  return (
    <div className="relative flex flex-col gap-4">
      {turn.fast === true && fold === null ? (
        <FastMark className="absolute -top-1 right-0 text-muted-foreground" />
      ) : null}
      {fold === null ? (
        body.map((segment) => (
          <SegmentView
            key={segment.id}
            segment={segment}
            now={now}
            onOpenChanges={actions.openChanges}
            resume={actions.resume}
            hint={actions.workHint}
          />
        ))
      ) : (
        <EndedTurnFold
          fold={fold}
          marker={turn.fast === true ? <FastMark /> : null}
          now={now}
          onOpenChanges={actions.openChanges}
          resume={actions.resume}
        />
      )}
      {turn.spawns.length === 0 ? null : (
        <div className="flex flex-col gap-3">
          {turn.spawns.map((spawn) => (
            <SpawnCard key={spawn.id} item={spawn} now={now} onOpenAgent={actions.openAgent} />
          ))}
        </div>
      )}
      {answer === null ? null : (
        <SegmentView
          segment={answer}
          now={now}
          onOpenChanges={actions.openChanges}
          resume={actions.resume}
        />
      )}
    </div>
  )
}

function TurnViewBody({
  turn,
  now,
  userName,
  actions,
  queued,
}: {
  turn: Turn
  now: number
  userName: string | undefined
  actions: TranscriptActions
  queued?: QueuedTurnActions | undefined
}) {
  switch (turn.kind) {
    case ETurnKind.User:
      return (
        <UserTurnView
          turn={turn}
          now={now}
          userName={userName}
          rewind={actions.rewind}
          summarise={actions.summarise}
          queued={queued}
        />
      )
    case ETurnKind.AgentSaid:
      return (
        <SegmentView
          segment={{ kind: ESegmentKind.Message, id: turn.id, item: turn.item, final: true }}
          now={now}
          onOpenChanges={actions.openChanges}
          resume={actions.resume}
        />
      )
    case ETurnKind.Report:
      return !turn.item.failed && isTeammateType(turn.item.agentType) ? (
        <ReportMessage item={turn.item} now={now} onOpenAgent={actions.openAgent} />
      ) : (
        <ReportNotice item={turn.item} onOpenAgent={actions.openAgent} />
      )
    case ETurnKind.Notice:
      return (
        <TranscriptNotice
          item={turn.item}
          now={now}
          pod={actions.podStart}
          onChangePodSize={actions.openPodSize}
          onRetryWake={actions.retryWake}
        />
      )
    case ETurnKind.SignIn:
      return <TranscriptSignIn item={turn.item} />
    case ETurnKind.Request:
      return <TranscriptRequest item={turn.item} />
    case ETurnKind.Rotation:
      return (
        <RotationDivider item={turn.item} timestamp={messageTimeOf({ at: turn.item.at, now })} />
      )
    case ETurnKind.Agent:
      return <AgentTurnView turn={turn} now={now} actions={actions} />
  }
}

export const TurnView = memo(
  TurnViewBody,
  (previous, next) =>
    isSameTurn({ previous: previous.turn, next: next.turn }) &&
    previous.now === next.now &&
    previous.userName === next.userName &&
    previous.actions === next.actions &&
    previous.queued === next.queued,
)
