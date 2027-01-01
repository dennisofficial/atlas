import Link from 'next/link'
import { ArchiveIcon, ListTodoIcon, SettingsIcon } from 'lucide-react'

import { Button } from '@dltech/atlas-ui/components/button'
import type { Project } from '@dltech/atlas-wire/web'

import { backlogHrefOf } from '@/features/backlog/backlog-href'
import {
  EProjectSettingsSection,
  hrefOfProjectSection,
} from '@/features/project-settings/project-settings-nav'
import { archivedSessionsHrefOf } from '@/features/shell/project-archived-href'
import { relativeTime } from '@/features/settings/data/personal/relative-time'

import { ProjectAvatar } from './project-avatar'

export const NO_REPOSITORY_LABEL = 'No repository'

export function ProjectRow({ project }: { project: Project }) {
  const settingsHref = hrefOfProjectSection({
    projectId: project.id,
    section: EProjectSettingsSection.Overview,
  })
  return (
    <li className="flex items-center gap-2 pr-3 transition-colors focus-within:bg-muted/50 hover:bg-muted/50">
      <Link
        href={`/threads/new?project=${encodeURIComponent(project.id)}`}
        className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 outline-none"
      >
        <ProjectAvatar name={project.name} repo={project.repo} photoUrl={project.photoUrl} />
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate text-sm font-medium">{project.name}</span>
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="truncate font-mono">{project.repo ?? NO_REPOSITORY_LABEL}</span>
            <span className="shrink-0">Updated {relativeTime({ from: project.updatedAt })}</span>
          </span>
        </span>
      </Link>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`${project.name} backlog`}
        nativeButton={false}
        render={<Link href={backlogHrefOf({ projectId: project.id })} />}
      >
        <ListTodoIcon />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`${project.name} archived sessions`}
        nativeButton={false}
        render={<Link href={archivedSessionsHrefOf(project.id)} />}
      >
        <ArchiveIcon />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`${project.name} settings`}
        nativeButton={false}
        render={<Link href={settingsHref} />}
      >
        <SettingsIcon />
      </Button>
    </li>
  )
}
