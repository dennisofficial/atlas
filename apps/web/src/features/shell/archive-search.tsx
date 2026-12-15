'use client'

import {
  useInfiniteQuery,
  type InfiniteData,
  type UseInfiniteQueryResult,
} from '@tanstack/react-query'
import { ArchiveRestoreIcon } from 'lucide-react'

import type { SessionSummary } from '@dltech/atlas-protocol'
import { Button } from '@dltech/atlas-ui/components/button'
import { CommandEmpty, CommandGroup, CommandItem } from '@dltech/atlas-ui/components/command'

import { archivedDateOf } from '@/features/sessions/archived-date'
import {
  ARCHIVED_SEARCH_LIMIT,
  archivedCursorOf,
  listArchivedSessions,
  type ArchivedCursor,
  type ArchivedPage,
} from '@/features/sessions/data/archived-sessions-api'
import { ARCHIVED_SESSIONS_KEY } from '@/lib/cloud-keys'

export const ARCHIVED_PREFIX = 'archived:'
const NO_PROJECT_LABEL = 'No project'

export type ArchivedQuery = UseInfiniteQueryResult<InfiniteData<ArchivedPage>>

export const useArchivedSearch = (args: { open: boolean; term: string }): ArchivedQuery =>
  useInfiniteQuery({
    queryKey: [ARCHIVED_SESSIONS_KEY, 'palette', args.term],
    queryFn: ({ pageParam }: { pageParam: ArchivedCursor | undefined }) =>
      listArchivedSessions({
        search: args.term,
        after: pageParam,
        limit: ARCHIVED_SEARCH_LIMIT,
      }),
    initialPageParam: undefined as ArchivedCursor | undefined,
    getNextPageParam: (last: ArchivedPage) => archivedCursorOf(last, ARCHIVED_SEARCH_LIMIT),
    enabled: args.open,
    staleTime: 10_000,
  })

function ArchivedRow({
  session,
  projectName,
  restoring,
  onOpen,
  onRestore,
}: {
  session: SessionSummary
  projectName: string
  restoring: boolean
  onOpen: () => void
  onRestore: () => void
}) {
  const label = session.title ?? session.excerpt ?? 'Archived chat'
  return (
    <CommandItem
      value={`${ARCHIVED_PREFIX}${session.sessionId}`}
      keywords={[label, session.excerpt ?? '']}
      onSelect={onOpen}
    >
      <ArchiveRestoreIcon className="text-muted-foreground" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate">{label}</span>
        <span className="truncate text-xs text-muted-foreground">
          {projectName}, archived {archivedDateOf(session)}
        </span>
      </span>
      <Button
        size="xs"
        variant="outline"
        disabled={restoring}
        aria-label={`Restore ${label}`}
        onClick={(event) => {
          event.preventDefault()
          event.stopPropagation()
          onRestore()
        }}
      >
        {restoring ? 'Restoring…' : 'Restore'}
      </Button>
    </CommandItem>
  )
}

export function ArchivedResults({
  query,
  rows,
  term,
  pending,
  projectNames,
  restoring,
  onOpen,
  onRestore,
}: {
  query: ArchivedQuery
  rows: readonly SessionSummary[]
  term: string
  pending: boolean
  projectNames: ReadonlyMap<string, string>
  restoring: ReadonlySet<string>
  onOpen: (session: SessionSummary) => void
  onRestore: (session: SessionSummary) => void
}) {
  if (pending || (query.isFetching && !query.data)) {
    return <p className="px-2 py-4 text-xs text-muted-foreground">Searching the archive…</p>
  }
  if (query.isError) {
    return (
      <div className="flex flex-col items-start gap-2 px-2 py-4 text-xs text-muted-foreground">
        <p>The archive is unavailable right now.</p>
        <Button size="xs" variant="outline" onClick={() => void query.refetch()}>
          Try again
        </Button>
      </div>
    )
  }
  if (query.isPending) {
    return <p className="px-2 py-4 text-xs text-muted-foreground">Reading the archive…</p>
  }
  if (rows.length === 0) {
    return (
      <CommandEmpty>
        {term === '' ? 'No archived chats yet.' : 'No archived chats match.'}
      </CommandEmpty>
    )
  }
  return (
    <CommandGroup heading="Archived">
      {rows.map((session) => (
        <ArchivedRow
          key={session.sessionId}
          session={session}
          projectName={
            session.projectId === null
              ? NO_PROJECT_LABEL
              : (projectNames.get(session.projectId) ?? NO_PROJECT_LABEL)
          }
          restoring={restoring.has(session.sessionId)}
          onOpen={() => onOpen(session)}
          onRestore={() => onRestore(session)}
        />
      ))}
      {query.hasNextPage && (
        <CommandItem
          value={`${ARCHIVED_PREFIX}more`}
          disabled={query.isFetchingNextPage}
          onSelect={() => void query.fetchNextPage()}
        >
          <span className="text-muted-foreground">
            {query.isFetchingNextPage ? 'Loading older chats…' : 'Show older chats'}
          </span>
        </CommandItem>
      )}
    </CommandGroup>
  )
}
