'use client'

import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query'
import { ArchiveIcon, ArrowLeftIcon, SearchIcon } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import type { SessionSummary } from '@dltech/atlas-protocol'
import { Button } from '@dltech/atlas-ui/components/button'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@dltech/atlas-ui/components/input-group'

import { archivedDateOf } from '@/features/sessions/archived-date'
import {
  ARCHIVED_PAGE_SIZE,
  archivedCursorOf,
  invalidateArchivedQueries,
  listArchivedSessions,
  restoreSession,
  type ArchivedCursor,
} from '@/features/sessions/data/archived-sessions-api'
import { sessionHref } from '@/features/shell/session-rows'
import { requestOpenSearch } from '@/features/shell/search-events'
import { messageOf } from '@/features/threads/data/message-of'
import { ARCHIVED_SESSIONS_KEY, PROJECTS_KEY } from '@/lib/cloud-keys'
import { useRouteParam } from '@/lib/route-param'
import { EQueryState, useCloudQuery } from '@/lib/use-cloud-query'

import { fetchProjects } from './data/projects-api'

const SEARCH_DEBOUNCE_MS = 200
const PROJECTS_PATH = '/projects'

function ArchivedRow({
  session,
  restoring,
  onRestore,
}: {
  session: SessionSummary
  restoring: boolean
  onRestore: () => void
}) {
  const title = session.title ?? session.excerpt ?? 'Archived chat'
  return (
    <li className="flex items-start gap-3 border-b border-border/60 py-3 last:border-b-0">
      <ArchiveIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
      <Link
        href={sessionHref(session.sessionId)}
        className="flex min-w-0 flex-1 flex-col gap-1 hover:[&_span:first-child]:underline"
      >
        <span className="truncate text-sm font-medium">{title}</span>
        {session.excerpt === undefined || session.excerpt === '' ? null : (
          <span className="line-clamp-2 text-xs text-muted-foreground">{session.excerpt}</span>
        )}
        <span className="text-xs text-muted-foreground">Archived {archivedDateOf(session)}</span>
      </Link>
      <Button
        size="sm"
        variant="outline"
        disabled={restoring}
        aria-label={`Restore ${title}`}
        onClick={onRestore}
      >
        Restore
      </Button>
    </li>
  )
}

export function ArchivedSessionsView() {
  const router = useRouter()
  const projectId = useRouteParam('projectId')
  const queryClient = useQueryClient()
  const projects = useCloudQuery({ key: PROJECTS_KEY, load: fetchProjects })
  const project =
    projects.state === EQueryState.Ready
      ? projects.data.find((entry) => entry.id === projectId)
      : undefined
  const [search, setSearch] = useState('')
  const [term, setTerm] = useState('')
  const [restoring, setRestoring] = useState<ReadonlySet<string>>(new Set())

  useEffect(() => {
    const timer = setTimeout(() => setTerm(search.trim()), SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [search])

  const archive = useInfiniteQuery({
    queryKey: [ARCHIVED_SESSIONS_KEY, projectId, term],
    queryFn: ({ pageParam }: { pageParam: ArchivedCursor | undefined }) =>
      listArchivedSessions({
        projectId,
        search: term === '' ? undefined : term,
        after: pageParam,
        limit: ARCHIVED_PAGE_SIZE,
      }),
    initialPageParam: undefined as ArchivedCursor | undefined,
    getNextPageParam: (last: { sessions: readonly SessionSummary[] }) =>
      archivedCursorOf({ sessions: last.sessions }, ARCHIVED_PAGE_SIZE),
  })

  const sessions = (archive.data?.pages ?? [])
    .flatMap((page) => page.sessions)
    .filter((session) => !restoring.has(session.sessionId))

  const handleRestore = async (session: SessionSummary) => {
    setRestoring((current) => new Set(current).add(session.sessionId))
    try {
      await restoreSession(session.sessionId)
      invalidateArchivedQueries(queryClient)
      router.push(sessionHref(session.sessionId))
    } catch (failure) {
      setRestoring((current) => {
        const next = new Set(current)
        next.delete(session.sessionId)
        return next
      })
      toast.error(messageOf(failure))
    }
  }

  const projectName = project?.name ?? 'Project'
  const missing = projects.state === EQueryState.Ready && project === undefined
  const empty =
    archive.isSuccess &&
    sessions.length === 0 &&
    archive.hasNextPage !== true &&
    !archive.isFetching

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-8 sm:px-7 sm:py-12">
        <header className="flex flex-col gap-3">
          <Link
            href={PROJECTS_PATH}
            className="flex w-fit items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeftIcon className="size-3.5" aria-hidden />
            All projects
          </Link>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="min-w-0 truncate text-xl font-medium tracking-tight">
              {projectName}
              <span className="ml-2 text-sm font-normal text-muted-foreground">Archived</span>
            </h1>
            <Button variant="ghost" size="sm" onClick={() => requestOpenSearch({ archived: true })}>
              <SearchIcon data-icon="inline-start" aria-hidden />
              Search all projects
            </Button>
          </div>
        </header>

        <InputGroup className="w-full sm:max-w-64">
          <InputGroupAddon>
            <SearchIcon aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            size="sm"
            aria-label="Search archived sessions"
            placeholder="Search archived chats"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </InputGroup>

        {missing ? (
          <p className="py-10 text-sm text-muted-foreground">This project no longer exists.</p>
        ) : archive.isError ? (
          <div className="flex flex-col items-start gap-3 py-10 text-sm text-muted-foreground">
            <p>The archive could not be read.</p>
            <Button variant="outline" size="sm" onClick={() => void archive.refetch()}>
              Try again
            </Button>
          </div>
        ) : archive.isPending ? (
          <p className="py-10 text-sm text-muted-foreground">Reading the archive…</p>
        ) : empty ? (
          <div className="flex flex-col items-start gap-2 py-12 text-sm text-muted-foreground">
            <ArchiveIcon className="size-5" aria-hidden />
            {term === '' ? (
              <p>No archived chats in {projectName}.</p>
            ) : (
              <>
                <p>No archived chats match “{term}”.</p>
                <Button variant="outline" size="sm" onClick={() => setSearch('')}>
                  Clear search
                </Button>
              </>
            )}
          </div>
        ) : (
          <>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Open a chat to read it. If its sandbox is gone, your first message after restore
              starts a new one.
            </p>
            <ul className="flex flex-col">
              {sessions.map((session) => (
                <ArchivedRow
                  key={session.sessionId}
                  session={session}
                  restoring={restoring.has(session.sessionId)}
                  onRestore={() => void handleRestore(session)}
                />
              ))}
            </ul>
            {archive.hasNextPage ? (
              <Button
                variant="outline"
                size="sm"
                className="w-fit"
                disabled={archive.isFetchingNextPage}
                onClick={() => void archive.fetchNextPage()}
              >
                {archive.isFetchingNextPage ? 'Loading older chats…' : 'Show older chats'}
              </Button>
            ) : null}
          </>
        )}
      </div>
    </div>
  )
}
