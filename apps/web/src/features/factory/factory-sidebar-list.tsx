'use client'

import { Factory, FolderGit2, MessageCircleQuestion, Search, X } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'

import {
  EFactoryBadge,
  factoryProjectBadgesOf,
  orderedFactoryProjectsOf,
  withLiveProjectRuns,
} from '@dltech/atlas-client/factory'
import type { FactoryProjectSummary } from '@dltech/atlas-protocol'
import { Button } from '@dltech/atlas-ui/components/button'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@dltech/atlas-ui/components/input-group'
import { Skeleton } from '@dltech/atlas-ui/components/skeleton'
import { cn } from '@dltech/atlas-ui/lib/utils'

import { useSessions } from '@/features/shell/use-sessions'
import type { CloudApiError } from '@/lib/cloud-api'
import { EQueryState } from '@/lib/use-cloud-query'

import { useFactoryList } from './data/factory-api'
import { useFactorySince } from './data/factory-since'
import { factoryHref, factoryProjectHref } from './factory-href'
import { StaleNotice } from '@/features/routines/parts/stale-notice'
import { isOlderApi } from '@/features/routines/parts/page-states'

const ROW_CLASS =
  'flex min-h-8 w-full items-center gap-3 rounded-md px-2 text-start outline-hidden hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring max-md:min-h-11'

const SKELETON_ROWS = [0, 1, 2]

const BADGE_TONE: Record<EFactoryBadge, string> = {
  [EFactoryBadge.Decisions]: 'text-warning',
  [EFactoryBadge.Failed]: 'text-warning',
  [EFactoryBadge.Waiting]: 'text-warning',
  [EFactoryBadge.Off]: 'text-foreground/60',
}

function ProjectRow({ summary, active }: { summary: FactoryProjectSummary; active: boolean }) {
  return (
    <Link
      href={factoryProjectHref(summary.projectId)}
      aria-current={active ? 'page' : undefined}
      className={cn(ROW_CLASS, active && 'bg-sidebar-accent')}
    >
      <FolderGit2 aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">{summary.projectName}</span>
      {factoryProjectBadgesOf(summary).map((badge) => {
        const decisions = badge.kind === EFactoryBadge.Decisions
        return (
          <span
            key={badge.kind}
            className={cn('flex shrink-0 items-center gap-1.5 text-xs', BADGE_TONE[badge.kind])}
          >
            {decisions ? <MessageCircleQuestion aria-hidden className="size-3.5" /> : null}
            {decisions ? <span className="sr-only">Decisions waiting:</span> : null}
            {badge.label}
          </span>
        )
      })}
    </Link>
  )
}

export function FactoryProjectNav({
  projects,
  activeProjectId,
}: {
  projects: readonly FactoryProjectSummary[]
  activeProjectId: string | null
}) {
  const [filter, setFilter] = useState('')
  const needle = filter.trim().toLowerCase()
  const shown = orderedFactoryProjectsOf(projects).filter((summary) =>
    summary.projectName.toLowerCase().includes(needle),
  )
  return (
    <>
      <InputGroup className="max-md:min-h-11">
        <InputGroupAddon>
          <Search aria-hidden />
        </InputGroupAddon>
        <InputGroupInput
          value={filter}
          placeholder="Search projects"
          aria-label="Search projects"
          onChange={(event) => setFilter(event.currentTarget.value)}
        />
        {filter === '' ? null : (
          <InputGroupAddon align="inline-end">
            <InputGroupButton aria-label="Clear search" onClick={() => setFilter('')}>
              <X aria-hidden />
            </InputGroupButton>
          </InputGroupAddon>
        )}
      </InputGroup>
      <Link
        href={factoryHref}
        aria-current={activeProjectId === null ? 'page' : undefined}
        className={cn(ROW_CLASS, 'font-medium', activeProjectId === null && 'bg-sidebar-accent')}
      >
        <Factory aria-hidden className="size-4" />
        All factories
      </Link>
      <nav aria-label="Factory projects" className="flex flex-col gap-0.5">
        <h2 className="px-2 py-1 text-xs text-muted-foreground">Projects</h2>
        {shown.map((summary) => (
          <ProjectRow
            key={summary.projectId}
            summary={summary}
            active={summary.projectId === activeProjectId}
          />
        ))}
        {shown.length === 0 && needle !== '' ? (
          <div className="flex flex-col items-start gap-1 p-2">
            <p className="wrap-anywhere">No projects match “{filter}”.</p>
            <Button size="sm" variant="outline" onClick={() => setFilter('')}>
              Clear search
            </Button>
          </div>
        ) : null}
        {projects.length === 0 ? (
          <p className="px-2 py-1 text-xs text-muted-foreground">No projects yet.</p>
        ) : null}
      </nav>
    </>
  )
}

function SidebarFailure({ error, onRetry }: { error: CloudApiError; onRetry: () => void }) {
  if (isOlderApi(error)) {
    return <p className="px-2 text-xs text-muted-foreground">Factory isn’t available yet.</p>
  }
  return (
    <div className="flex flex-col items-start gap-1 px-2">
      <p className="text-xs text-destructive">Projects did not load.</p>
      <Button size="xs" variant="outline" onClick={onRetry}>
        Try again
      </Button>
    </div>
  )
}

export function FactorySidebarList({ activeProjectId }: { activeProjectId: string | null }) {
  const since = useFactorySince()
  const query = useFactoryList(since)
  const sessions = useSessions()
  return (
    <div className="flex flex-col gap-3 p-2 text-sm">
      <StaleNotice
        queries={[query]}
        words="Projects could not be refreshed."
        className="px-2 text-xs"
      />
      {query.state === EQueryState.Loading ? (
        <div role="status" aria-label="Loading projects" className="flex flex-col gap-2">
          {SKELETON_ROWS.map((row) => (
            <Skeleton key={row} className="h-7 w-full" />
          ))}
        </div>
      ) : null}
      {query.state === EQueryState.Failed ? (
        <SidebarFailure error={query.error} onRetry={query.reload} />
      ) : null}
      {query.state === EQueryState.Ready ? (
        <FactoryProjectNav
          projects={withLiveProjectRuns({ projects: query.data.projects, sessions })}
          activeProjectId={activeProjectId}
        />
      ) : null}
    </div>
  )
}
