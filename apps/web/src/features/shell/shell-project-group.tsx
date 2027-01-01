import { Archive, ChevronRight, GripVertical, ListTodo, Settings, SquarePen } from 'lucide-react'
import type { ReactNode, Ref } from 'react'

import { NO_PROJECT_PRESELECTION } from '@dltech/atlas-client/session'
import { pollingNoticeOf } from '@dltech/atlas-core'
import { SidebarMenu } from '@dltech/atlas-ui/components/sidebar'
import { cn } from '@dltech/atlas-ui/lib/utils'

import { backlogHrefOf } from '@/features/backlog/backlog-href'
import {
  EProjectSettingsSection,
  hrefOfProjectSection,
} from '@/features/project-settings/project-settings-nav'
import { PollingNotice } from '@/features/repo-tracking/polling-notice'
import { useRepoTracking } from '@/features/repo-tracking/repo-tracking-scope'

import { ProjectHeaderIcon } from './project-header-icon'
import { ProjectHoverCard } from './project-hover-card'
import { archivedSessionsHrefOf } from './project-archived-href'
import { ProjectCard } from './shell-project-card'
import { projectReposOf } from './shell-repo-scope'
import { RowAction } from './shell-row-action'
import { ThreadRow } from './shell-thread-row'
import { hasThread, projectNameOf, type ProjectThreads } from './thread-partition'
import { UnreadPill } from './unread-pill'

const COUNT_CLASS = 'font-mono text-xs text-muted-foreground tabular-nums'

const HEADER_CLASS =
  'group/project flex h-8 items-center gap-2 rounded-lg px-2 text-muted-foreground'

const HOVER_ONLY_CLASS =
  'group-hover/project:hidden group-data-popup-open/project:hidden group-has-[:focus-visible]/project:hidden pointer-coarse:hidden'

const HEADER_ACTIONS_REVEAL_CLASS =
  'hidden group-hover/project:flex group-data-popup-open/project:flex group-has-[:focus-visible]/project:flex pointer-coarse:flex'

const newThreadHrefOf = (project: ProjectThreads['project']): string =>
  `/threads/new?project=${encodeURIComponent(project?.id ?? NO_PROJECT_PRESELECTION)}`

const newThreadLabelOf = (project: ProjectThreads['project']): string =>
  project === null ? 'New thread without a project' : `New thread in ${project.name}`

export interface GroupReorder {
  cardRef: Ref<HTMLElement>
  handleRef: Ref<HTMLButtonElement>
  dragging: boolean
  suppressHoverCard: boolean
}

function GroupHeader({
  entry,
  suppressHoverCard,
  children,
}: {
  entry: ProjectThreads
  suppressHoverCard: boolean
  children: ReactNode
}) {
  if (entry.project === null) return <div className={HEADER_CLASS}>{children}</div>
  return (
    <ProjectHoverCard
      project={entry.project}
      className={HEADER_CLASS}
      suppressed={suppressHoverCard}
    >
      {children}
    </ProjectHoverCard>
  )
}

function ReorderHandle({ name, handleRef }: { name: string; handleRef: Ref<HTMLButtonElement> }) {
  return (
    <button
      ref={handleRef}
      type="button"
      aria-label={`Reorder ${name}`}
      className="flex size-5 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground outline-hidden hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
    >
      <GripVertical className="size-3.5" />
    </button>
  )
}

export interface ProjectGroupProps {
  entry: ProjectThreads
  open: boolean
  onOpenChange: (open: boolean) => void
  activeThreadId: string | null
  unreadCount?: number
  reorder?: GroupReorder
}

export function ProjectGroup({
  entry,
  open,
  onOpenChange,
  activeThreadId,
  unreadCount = 0,
  reorder,
}: ProjectGroupProps) {
  const { project, sessions } = entry
  const name = projectNameOf(project)
  const tracking = useRepoTracking()
  const notice = pollingNoticeOf({ repos: projectReposOf(project), tracking })
  const dragging = reorder?.dragging ?? false
  const selected =
    activeThreadId !== null && hasThread({ entries: [entry], threadId: activeThreadId })
  const handleToggle = () => onOpenChange(!open)
  return (
    <ProjectCard selected={selected} dragging={dragging} cardRef={reorder?.cardRef}>
      <GroupHeader entry={entry} suppressHoverCard={reorder?.suppressHoverCard ?? false}>
        <button
          type="button"
          onClick={handleToggle}
          aria-expanded={open}
          className="flex min-w-0 items-center gap-2 text-xs outline-hidden"
        >
          <ProjectHeaderIcon project={project} />
          <span className="truncate">{name}</span>
        </button>
        <span className="min-w-3 flex-1" />
        <span
          className={cn(
            'flex shrink-0 items-center gap-1.5',
            dragging ? 'hidden' : HOVER_ONLY_CLASS,
          )}
        >
          <UnreadPill count={unreadCount} />
          {!open && <span className={COUNT_CLASS}>{sessions.length}</span>}
        </span>
        <div
          className={cn(
            'shrink-0 items-center gap-1',
            dragging ? 'flex' : HEADER_ACTIONS_REVEAL_CLASS,
          )}
        >
          {project !== null && (
            <span className="hidden pointer-coarse:contents">
              <RowAction
                label="Project settings"
                href={hrefOfProjectSection({
                  projectId: project.id,
                  section: EProjectSettingsSection.Overview,
                })}
              >
                <Settings />
              </RowAction>
            </span>
          )}
          {project !== null && (
            <RowAction label="Backlog" href={backlogHrefOf({ projectId: project.id })}>
              <ListTodo />
            </RowAction>
          )}
          {project !== null && (
            <RowAction label="Archived sessions" href={archivedSessionsHrefOf(project.id)}>
              <Archive />
            </RowAction>
          )}
          <RowAction label={newThreadLabelOf(project)} href={newThreadHrefOf(project)}>
            <SquarePen />
          </RowAction>
          <UnreadPill count={unreadCount} className="hidden pointer-coarse:inline-flex" />
          <span className={COUNT_CLASS}>{sessions.length}</span>
          <button
            type="button"
            onClick={handleToggle}
            aria-label={open ? 'Collapse project' : 'Expand project'}
            className="flex size-5 items-center justify-center rounded-md text-muted-foreground outline-hidden hover:text-foreground"
          >
            <ChevronRight className={cn('size-3.5 transition-transform', open && 'rotate-90')} />
          </button>
          {reorder !== undefined && <ReorderHandle name={name} handleRef={reorder.handleRef} />}
        </div>
      </GroupHeader>
      {notice === undefined ? null : (
        <PollingNotice
          key={notice.repoFullName}
          repoFullName={notice.repoFullName}
          installUrl={notice.installUrl}
        />
      )}
      {open && (
        <SidebarMenu>
          {sessions.map((session) => (
            <ThreadRow
              key={session.id}
              session={session}
              projectName={name}
              activeThreadId={activeThreadId}
            />
          ))}
        </SidebarMenu>
      )}
    </ProjectCard>
  )
}
