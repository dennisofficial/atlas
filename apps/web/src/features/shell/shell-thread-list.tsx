import Link from 'next/link'
import { useMemo, type ReactNode } from 'react'

import { SidebarGroup } from '@dltech/atlas-ui/components/sidebar'
import type { RepoTrackingIndex } from '@dltech/atlas-session-details'
import type { ProjectMove, SessionBucketCounts } from '@dltech/atlas-wire/web'

import type { ApiPrStatesSubscribe } from '@/features/threads/data/api-pr-states-source'
import { useApiPrStates } from '@/features/threads/data/use-api-pr-states'

import { useCollapsedProjects } from './collapsed-projects'
import { useRepoCoverage } from '@/features/repo-tracking/repo-tracking-source'
import { RepoTrackingScope } from '@/features/repo-tracking/repo-tracking-scope'
import { SidebarPrStatesProvider } from './shell-sidebar-pr-states'
import { ThreadFamilyProvider } from './shell-thread-family'
import { Bucket } from './shell-bucket'
import { ProjectGroup } from './shell-project-group'
import { ProjectReorderProvider } from './project-reorder-provider'
import { unreadByProjectOf } from './project-unread'
import { sidebarReposOf } from './shell-repo-scope'
import { SortableProjectGroup } from './shell-sortable-project-group'
import {
  countThreads,
  mainThreadsOf,
  partitionThreads,
  projectKeyOf,
  type ProjectThreads,
} from './thread-partition'

export interface ThreadListProps {
  entries: readonly ProjectThreads[]
  counts?: SessionBucketCounts | null
  activeThreadId: string | null
  subscribe?: ApiPrStatesSubscribe
  onMoveProject?: (move: ProjectMove) => void
  tracking?: RepoTrackingIndex
}

function NoProjects() {
  return (
    <p className="px-2 text-sm text-muted-foreground">
      No projects yet.{' '}
      <Link href="/projects" className="text-foreground underline-offset-4 hover:underline">
        Add one
      </Link>
    </p>
  )
}

function LiveRepoTracking({
  entries,
  children,
}: {
  entries: readonly ProjectThreads[]
  children: ReactNode
}) {
  const repos = useMemo(() => sidebarReposOf(entries), [entries])
  const tracking = useRepoCoverage({ repos })
  return <RepoTrackingScope tracking={tracking}>{children}</RepoTrackingScope>
}

export function ThreadList(props: ThreadListProps) {
  const family = useMemo(
    () => props.entries.flatMap((entry) => mainThreadsOf(entry.sessions)),
    [props.entries],
  )
  const states = useApiPrStates({
    subscribe: props.subscribe,
    enabled: family.some((thread) => thread.runner !== 'local'),
  })
  const body = (
    <ThreadFamilyProvider threads={family}>
      <SidebarPrStatesProvider states={states}>
        <ThreadListContent {...props} />
      </SidebarPrStatesProvider>
    </ThreadFamilyProvider>
  )
  if (props.tracking !== undefined)
    return <RepoTrackingScope tracking={props.tracking}>{body}</RepoTrackingScope>
  return <LiveRepoTracking entries={props.entries}>{body}</LiveRepoTracking>
}

const countSessionRows = (entries: readonly ProjectThreads[]): number =>
  entries.reduce(
    (total, entry) => total + entry.sessions.filter((session) => session.view !== undefined).length,
    0,
  )

const bucketTotalOf = (args: {
  streamCount: number | undefined
  entries: readonly ProjectThreads[]
}): number =>
  args.streamCount === undefined
    ? countThreads(args.entries)
    : args.streamCount + countSessionRows(args.entries)

function ThreadListContent({ entries, counts, activeThreadId, onMoveProject }: ThreadListProps) {
  const projects = useCollapsedProjects()
  const partition = useMemo(() => partitionThreads({ entries }), [entries])
  const unread = useMemo(
    () => unreadByProjectOf({ groups: partition.groups, activeThreadId }),
    [partition.groups, activeThreadId],
  )
  const sortableIds = useMemo(
    () => partition.groups.flatMap((entry) => (entry.project === null ? [] : [entry.project.id])),
    [partition.groups],
  )
  const archivedTotal = bucketTotalOf({
    streamCount: counts?.archived,
    entries: partition.archived,
  })

  if (entries.every((entry) => entry.project === null && entry.sessions.length === 0)) {
    return (
      <SidebarGroup>
        <NoProjects />
      </SidebarGroup>
    )
  }

  const groups = partition.groups.map((entry) => {
    const key = projectKeyOf(entry.project)
    const props = {
      entry,
      open: projects.isOpen(key),
      onOpenChange: (open: boolean) => projects.setOpen({ projectKey: key, open }),
      activeThreadId,
      unreadCount: unread.get(entry.project?.id ?? null) ?? 0,
    }
    if (entry.project === null || onMoveProject === undefined) {
      return <ProjectGroup key={key} {...props} />
    }
    return (
      <SortableProjectGroup
        key={key}
        projectId={entry.project.id}
        index={sortableIds.indexOf(entry.project.id)}
        {...props}
      />
    )
  })

  return (
    <SidebarGroup>
      <div className="flex flex-col gap-2">
        {onMoveProject === undefined ? (
          groups
        ) : (
          <ProjectReorderProvider visibleIds={sortableIds} onMoveProject={onMoveProject}>
            {groups}
          </ProjectReorderProvider>
        )}
        {partition.archived.length > 0 && (
          <div className="flex flex-col gap-0.5">
            <Bucket
              label="Archived"
              entries={partition.archived}
              total={archivedTotal}
              activeThreadId={activeThreadId}
            />
          </div>
        )}
      </div>
    </SidebarGroup>
  )
}
