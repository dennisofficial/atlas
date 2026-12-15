import { Archive, ImagePlus, Settings } from 'lucide-react'
import Link from 'next/link'
import { type ReactNode, useState } from 'react'

import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from '@dltech/atlas-ui/components/hover-card'
import { Separator } from '@dltech/atlas-ui/components/separator'
import type { Project, ProjectRecentCommits } from '@dltech/atlas-wire/web'

import {
  EProjectSettingsSection,
  hrefOfProjectSection,
} from '@/features/project-settings/project-settings-nav'

import type { CloudQuery } from '@/lib/use-cloud-query'

import { ProjectCommitsSection } from './project-commits-section'
import { archivedSessionsHrefOf } from './project-archived-href'
import { RowAction } from './shell-row-action'
import { useClock } from './use-clock'
import { useProjectCommits } from './use-project-commits'

const NONE = 'None'

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <span className="flex min-w-0 items-center gap-1.5 font-mono text-foreground">
        <span className="truncate">{children}</span>
      </span>
    </div>
  )
}

export function ProjectHoverCardBody({
  project,
  commits,
  now,
}: {
  project: Project
  commits: CloudQuery<ProjectRecentCommits>
  now: number
}) {
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 truncate text-sm font-medium">{project.name}</p>
        <span className="flex shrink-0 items-center gap-1">
          <RowAction
            label="Change photo"
            href={hrefOfProjectSection({
              projectId: project.id,
              section: EProjectSettingsSection.Overview,
            })}
          >
            <ImagePlus />
          </RowAction>
          <RowAction
            label="Project settings"
            href={`/projects/${encodeURIComponent(project.id)}/settings`}
          >
            <Settings />
          </RowAction>
        </span>
      </div>
      {project.description.length === 0 ? null : (
        <p className="line-clamp-2 text-xs text-muted-foreground">{project.description}</p>
      )}
      <Separator />
      <div className="flex flex-col gap-1.5">
        <DetailRow label="Repository">{project.repo ?? NONE}</DetailRow>
        <DetailRow label="Base branch">{project.baseBranch ?? NONE}</DetailRow>
      </div>
      <Separator />
      <ProjectCommitsSection query={commits} now={now} />
      <Separator />
      <Link
        href={archivedSessionsHrefOf(project.id)}
        className="flex items-center gap-1.5 rounded-md text-xs text-muted-foreground outline-hidden hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
      >
        <Archive className="size-3.5" />
        Archived sessions
      </Link>
    </div>
  )
}

function ProjectHoverCardLiveBody({ project }: { project: Project }) {
  const commits = useProjectCommits(project.id)
  const now = useClock()
  return <ProjectHoverCardBody project={project} commits={commits} now={now} />
}

export function ProjectHoverCard({
  project,
  className,
  suppressed = false,
  children,
}: {
  project: Project
  className?: string
  suppressed?: boolean
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const handleOpenChange = (next: boolean) => setOpen(next)
  const shown = open && !suppressed
  return (
    <HoverCard open={shown} onOpenChange={handleOpenChange}>
      <HoverCardTrigger delay={350} closeDelay={100} render={<div className={className} />}>
        {children}
      </HoverCardTrigger>
      <HoverCardContent
        side="right"
        align="start"
        sideOffset={8}
        alignOffset={-6}
        className="w-128 max-w-[calc(100vw-1.5rem)] max-h-[calc(100dvh-1.5rem)] overflow-y-auto"
      >
        {shown ? <ProjectHoverCardLiveBody project={project} /> : null}
      </HoverCardContent>
    </HoverCard>
  )
}
