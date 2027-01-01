'use client'

import {
  CircleAlert,
  CircleCheck,
  CirclePause,
  History,
  MessageCircleQuestion,
  Pencil,
  Play,
  RotateCcw,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import Link from 'next/link'
import { useId, type ReactNode } from 'react'

import { EStatusKind, type PageStatus } from '@dltech/atlas-client/routines'
import { Button } from '@dltech/atlas-ui/components/button'
import { cn } from '@dltech/atlas-ui/lib/utils'

import { sessionHref } from '@/features/shell/session-rows'

const ICONS: Record<EStatusKind, { Icon: LucideIcon; tone: string }> = {
  [EStatusKind.Failed]: { Icon: CircleAlert, tone: 'text-warning' },
  [EStatusKind.Waiting]: { Icon: MessageCircleQuestion, tone: 'text-warning' },
  [EStatusKind.Running]: { Icon: Play, tone: 'text-foreground' },
  [EStatusKind.Paused]: { Icon: CirclePause, tone: 'text-foreground/70' },
  [EStatusKind.Finished]: { Icon: CircleCheck, tone: 'text-success' },
  [EStatusKind.FirstRun]: { Icon: CircleCheck, tone: 'text-success' },
  [EStatusKind.Quiet]: { Icon: CircleCheck, tone: 'text-success' },
}

const ACTION = 'max-md:min-h-11'

export function StatusCard({
  Icon,
  tone,
  title,
  description,
  children,
}: {
  Icon: LucideIcon
  tone: string
  title: string
  description: string
  children: ReactNode
}) {
  const id = useId()
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-3 rounded-xl border border-border bg-card/35 p-4 sm:p-5"
    >
      <h2 id={id} className="flex items-center gap-2 text-[17px] font-medium tracking-tight">
        <Icon aria-hidden className={cn('size-5 shrink-0', tone)} />
        {title}
      </h2>
      <p className="text-foreground/75 wrap-anywhere">{description}</p>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </section>
  )
}

export function RunStatusCard({
  status,
  nextRunWords,
  retrying,
  retryLabel,
  onRetry,
  onRuns,
  onResume,
  onEdit,
}: {
  status: PageStatus
  nextRunWords: string | null
  retrying: boolean
  retryLabel: string
  onRetry: (routineId: string) => void
  onRuns?: (() => void) | undefined
  onResume?: (() => void) | undefined
  onEdit?: (() => void) | undefined
}) {
  const { Icon, tone } = ICONS[status.kind]
  const failed = status.kind === EStatusKind.Failed
  const running = status.kind === EStatusKind.Running
  const waiting = status.kind === EStatusKind.Waiting
  const { routineId, sessionId } = status
  const session =
    (failed || running || waiting) && sessionId !== null ? (
      <Button
        variant={waiting ? 'default' : 'outline'}
        className={ACTION}
        nativeButton={false}
        render={<Link href={sessionHref(sessionId)} />}
      >
        <History data-icon="inline-start" />
        {failed ? 'View failed run' : 'Open session'}
      </Button>
    ) : null
  return (
    <div aria-live="polite">
      <StatusCard Icon={Icon} tone={tone} title={status.title} description={status.description}>
        {failed && routineId !== null ? (
          <Button className={ACTION} disabled={retrying} onClick={() => onRetry(routineId)}>
            <RotateCcw data-icon="inline-start" />
            {retryLabel}
          </Button>
        ) : null}
        {status.kind === EStatusKind.Paused && onResume !== undefined ? (
          <Button variant="outline" className={ACTION} onClick={onResume}>
            <Play data-icon="inline-start" />
            Resume
          </Button>
        ) : null}
        {status.kind === EStatusKind.Finished && onEdit !== undefined ? (
          <Button variant="outline" className={ACTION} onClick={onEdit}>
            <Pencil data-icon="inline-start" />
            Edit schedule
          </Button>
        ) : null}
        {session ??
          (onRuns === undefined ? null : (
            <Button variant="outline" className={ACTION} onClick={onRuns}>
              <History data-icon="inline-start" />
              View runs
            </Button>
          ))}
        {status.kind === EStatusKind.Quiet && nextRunWords !== null ? (
          <span className="text-[13px] text-foreground/70">Next run · {nextRunWords}</span>
        ) : null}
      </StatusCard>
    </div>
  )
}
