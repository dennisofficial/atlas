'use client'

import { CircleCheck, ChevronRight, FolderGit2, MessageCircleQuestion } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'

import {
  EFactoryProjectState,
  factoryOldestDecisionsWordsOf,
  factoryProjectAlertsOf,
  factoryProjectLineOf,
  factoryProjectStateOf,
  hasFactoryRunOf,
  orderedFactoryProjectsOf,
  withLiveProjectRuns,
} from '@dltech/atlas-client/factory'
import { timeWordsOf } from '@dltech/atlas-client/routines'
import type { BacklogItemSummary, FactoryListOutput, Routine } from '@dltech/atlas-protocol'
import { cn } from '@dltech/atlas-ui/lib/utils'

import { BacklogItemSheet } from '@/features/backlog/backlog-item-sheet'
import { useSessions } from '@/features/shell/use-sessions'

import { decisionKeyOf, FactoryDecisionList } from './factory-decision-list'
import { factoryProjectHref } from './factory-href'
import { FactoryPartialNote } from './factory-partial-note'

type Decision = FactoryListOutput['decisions'][number]

function Waiting({ decisions, total }: { decisions: readonly Decision[]; total: number }) {
  const [opened, setOpened] = useState<BacklogItemSummary | null>(null)
  const Icon = total > 0 ? MessageCircleQuestion : CircleCheck
  return (
    <section aria-label="Decisions" className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 text-lg font-medium tracking-tight">
        <Icon aria-hidden className={cn('size-5', total > 0 ? 'text-warning' : 'text-success')} />
        {total > 0 ? `Waiting for you · ${total}` : 'No decisions waiting'}
      </h2>
      <FactoryDecisionList
        startsOpen={false}
        onOpenItem={setOpened}
        entries={decisions.map((item) => {
          const label = [item.projectName, item.routineName].filter(Boolean).join(' · ')
          return { item, eyebrow: label, label }
        })}
      />
      <FactoryPartialNote
        words={factoryOldestDecisionsWordsOf({ shown: decisions.length, total })}
      />
      <BacklogItemSheet
        key={opened === null ? 'closed' : decisionKeyOf(opened)}
        projectId={opened?.projectId ?? ''}
        number={opened?.number ?? null}
        onClose={() => setOpened(null)}
      />
    </section>
  )
}

export function FactoryOverview({
  list,
  stale = false,
  routines,
  now,
  timeZone,
}: {
  list: FactoryListOutput
  stale?: boolean
  routines: readonly Routine[]
  now: number
  timeZone: string
}) {
  const sessions = useSessions()
  const projects = orderedFactoryProjectsOf(
    withLiveProjectRuns({ projects: list.projects, sessions }),
  )
  return (
    <>
      {stale && list.decisionsTotal === 0 ? null : (
        <Waiting decisions={list.decisions} total={list.decisionsTotal} />
      )}
      <section aria-label="All projects" className="flex flex-col gap-2">
        <h2 className="text-base font-medium tracking-tight">All projects</h2>
        {projects.length === 0 ? (
          <p className="text-foreground/75">
            A factory keeps a project in shape with scheduled jobs.{' '}
            <Link href="/projects" className="underline underline-offset-2">
              Add a project
            </Link>{' '}
            to set one up.
          </p>
        ) : (
          <ul className="divide-y divide-border/80">
            {projects.map((summary) => {
              const state = factoryProjectStateOf(summary)
              const hasRun = hasFactoryRunOf({ routines, projectId: summary.projectId })
              const next = summary.nextRunAt
              const alerting = factoryProjectAlertsOf(summary)
              return (
                <li key={summary.projectId}>
                  <Link
                    href={factoryProjectHref(summary.projectId)}
                    className="flex min-h-16 w-full items-center gap-3 rounded-md py-3 outline-hidden hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <FolderGit2 aria-hidden className="size-4 shrink-0 text-foreground/70" />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate font-medium">{summary.projectName}</span>
                      <span
                        className={cn(
                          'text-[13px] wrap-anywhere',
                          alerting ? 'text-warning' : 'text-foreground/70',
                        )}
                      >
                        {factoryProjectLineOf({ summary, hasRun })}
                      </span>
                    </span>
                    {state === EFactoryProjectState.None ? (
                      <span className="text-[13px]">Set up</span>
                    ) : state === EFactoryProjectState.On ? (
                      <span className="text-end text-[13px] text-foreground/70">
                        {next === null ? (
                          'Paused'
                        ) : (
                          <>
                            <span className="max-sm:sr-only">Next run · </span>
                            {timeWordsOf({ iso: next, now, timeZone })}
                          </>
                        )}
                      </span>
                    ) : null}
                    <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </>
  )
}
