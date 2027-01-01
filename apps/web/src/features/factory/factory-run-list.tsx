'use client'

import {
  Check,
  ChevronDown,
  CircleAlert,
  CircleDot,
  CircleSlash,
  MessageCircleQuestion,
  Play,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'

import {
  EFactoryRunState,
  FACTORY_RUN_WORD,
  factoryDayTimeOf,
  factoryRunDetailOf,
} from '@dltech/atlas-client/factory'
import type { FactoryRun, RoutineRunRow } from '@dltech/atlas-protocol'
import { cn } from '@dltech/atlas-ui/lib/utils'

import { sessionHref } from '@/features/shell/session-rows'
import { useSessions } from '@/features/shell/use-sessions'

export type FactoryRunLine = {
  run: RoutineRunRow
  lastRun: FactoryRun | null
  jobName?: string | undefined
}

const ICONS: Record<EFactoryRunState, { Icon: LucideIcon; tone: string }> = {
  [EFactoryRunState.Running]: { Icon: Play, tone: 'text-foreground' },
  [EFactoryRunState.Waiting]: { Icon: MessageCircleQuestion, tone: 'text-warning' },
  [EFactoryRunState.Completed]: { Icon: Check, tone: 'text-success' },
  [EFactoryRunState.Failed]: { Icon: CircleAlert, tone: 'text-warning' },
  [EFactoryRunState.Skipped]: { Icon: CircleSlash, tone: 'text-foreground/70' },
  [EFactoryRunState.Started]: { Icon: CircleDot, tone: 'text-foreground/70' },
}

const DETAIL: Record<EFactoryRunState, string | null> = {
  [EFactoryRunState.Running]: 'The session is working.',
  [EFactoryRunState.Waiting]: 'The session stopped until you answer.',
  [EFactoryRunState.Completed]: 'The run finished. Its transcript has what it did.',
  [EFactoryRunState.Failed]: 'The run stopped before it finished.',
  [EFactoryRunState.Skipped]: 'No session started.',
  [EFactoryRunState.Started]: null,
}

function RunRow({
  line,
  state,
  reason,
  open,
  now,
  timeZone,
  onToggle,
}: {
  line: FactoryRunLine
  state: EFactoryRunState
  reason: string | null
  open: boolean
  now: number
  timeZone: string
  onToggle: () => void
}) {
  const { run, jobName } = line
  const { Icon, tone } = ICONS[state]
  const detail = reason ?? DETAIL[state]
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex min-h-11 w-full items-center gap-3 rounded-md py-2 text-start outline-hidden hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Icon aria-hidden className={`size-4 shrink-0 ${tone}`} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          {jobName === undefined ? null : <span className="truncate">{jobName}</span>}
          <span className="text-[13px] text-foreground/75">
            {factoryDayTimeOf({ iso: run.at, now, timeZone })}
          </span>
        </span>
        <span
          className={cn(
            'shrink-0 text-[13px]',
            state === EFactoryRunState.Waiting && 'text-warning',
          )}
        >
          {FACTORY_RUN_WORD[state]}
        </span>
        <ChevronDown
          aria-hidden
          className={`size-4 shrink-0 text-muted-foreground ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open ? (
        <div className="ms-7 flex flex-col items-start gap-1.5 pb-3">
          {detail === null ? null : <p className="text-foreground/75 wrap-anywhere">{detail}</p>}
          {run.sessionId === null ? null : (
            <Link
              href={sessionHref(run.sessionId)}
              className="rounded-sm underline underline-offset-2 outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            >
              Open transcript
            </Link>
          )}
        </div>
      ) : null}
    </li>
  )
}

export function FactoryRunList({
  lines,
  now,
  timeZone,
}: {
  lines: readonly FactoryRunLine[]
  now: number
  timeZone: string
}) {
  const sessions = useSessions()
  const [opened, setOpened] = useState<string | null>(null)
  if (lines.length === 0) {
    return <p className="text-foreground/75">No runs yet.</p>
  }
  return (
    <ul className="divide-y divide-border/80">
      {lines.map((line) => {
        const { runId } = line.run
        const { state, reason } = factoryRunDetailOf({
          run: line.run,
          lastRun: line.lastRun,
          sessions,
        })
        return (
          <RunRow
            key={runId}
            line={line}
            state={state}
            reason={reason}
            open={opened === runId}
            now={now}
            timeZone={timeZone}
            onToggle={() => setOpened(opened === runId ? null : runId)}
          />
        )
      })}
    </ul>
  )
}
