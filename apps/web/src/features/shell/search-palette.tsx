'use client'

import { useQueryClient } from '@tanstack/react-query'
import { FolderGit2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import type { SessionSummary } from '@dltech/atlas-protocol'
import { Button } from '@dltech/atlas-ui/components/button'
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from '@dltech/atlas-ui/components/command'

import {
  invalidateArchivedQueries,
  restoreSession,
} from '@/features/sessions/data/archived-sessions-api'
import { messageOf } from '@/features/threads/data/message-of'

import { ARCHIVED_PREFIX, ArchivedResults, useArchivedSearch } from './archive-search'
import {
  ESearchKind,
  searchHrefOf,
  searchItemsOf,
  searchScoreOf,
  type SearchItem,
} from './search-items'
import { sessionHref } from './session-rows'
import { useOpenSearchRequests } from './search-events'
import { ThreadStatusIcon } from './shell-status-icon'
import type { ProjectThreads } from './thread-partition'

export interface SearchPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  entries: readonly ProjectThreads[]
}

enum ESearchScope {
  Active = 'active',
  Archived = 'archived',
}

const SCOPES = [
  { value: ESearchScope.Active, label: 'Active' },
  { value: ESearchScope.Archived, label: 'Archived' },
] as const

const SEARCH_DEBOUNCE_MS = 200

const filterItem = (value: string, search: string, keywords?: string[]): number =>
  value.startsWith(ARCHIVED_PREFIX) ? 1 : searchScoreOf({ search, keywords: keywords ?? [] })

function SearchRow({ item, onSelect }: { item: SearchItem; onSelect: (item: SearchItem) => void }) {
  const value = `${item.kind}:${item.id}`
  if (item.kind === ESearchKind.Project) {
    return (
      <CommandItem value={value} keywords={[item.label]} onSelect={() => onSelect(item)}>
        <FolderGit2 className="text-muted-foreground" />
        <span className="truncate">{item.label}</span>
      </CommandItem>
    )
  }
  return (
    <CommandItem value={value} keywords={[item.label]} onSelect={() => onSelect(item)}>
      <ThreadStatusIcon status={item.status} />
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      <CommandShortcut className="shrink-0 tracking-normal">{item.projectName}</CommandShortcut>
    </CommandItem>
  )
}

export function SearchPalette({ open, onOpenChange, entries }: SearchPaletteProps) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const { threads, projects } = searchItemsOf(entries)
  const projectNames = new Map(projects.map((item) => [item.id, item.label]))
  const [scope, setScope] = useState<ESearchScope>(ESearchScope.Active)
  useOpenSearchRequests((archived) =>
    setScope(archived ? ESearchScope.Archived : ESearchScope.Active),
  )
  const [search, setSearch] = useState('')
  const [term, setTerm] = useState('')
  const [restoring, setRestoring] = useState<ReadonlySet<string>>(new Set())

  useEffect(() => {
    if (!open) return undefined
    const timer = setTimeout(() => setTerm(search.trim()), SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [open, search])

  const reset = () => {
    setSearch('')
    setTerm('')
    setScope(ESearchScope.Active)
    setRestoring(new Set())
  }

  const handleOpenChange = (next: boolean) => {
    if (!next) reset()
    onOpenChange(next)
  }

  const archivedScope = scope === ESearchScope.Archived
  const archivedQuery = useArchivedSearch({ open: open && archivedScope, term })
  const archivedRows = (archivedQuery.data?.pages ?? []).flatMap((page) => page.sessions)

  const handleSelect = (item: SearchItem) => {
    handleOpenChange(false)
    router.push(searchHrefOf(item))
  }

  const handleOpenArchived = (session: SessionSummary) => {
    handleOpenChange(false)
    router.push(sessionHref(session.sessionId))
  }

  const handleRestoreArchived = async (session: SessionSummary) => {
    setRestoring((current) => new Set(current).add(session.sessionId))
    try {
      await restoreSession(session.sessionId)
      invalidateArchivedQueries(queryClient)
      handleOpenChange(false)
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

  return (
    <CommandDialog
      open={open}
      onOpenChange={handleOpenChange}
      title="Search"
      description="Search threads, projects and the archive"
    >
      <Command filter={filterItem}>
        <CommandInput
          value={search}
          onValueChange={setSearch}
          placeholder={archivedScope ? 'Search archived chats…' : 'Search threads and projects…'}
        />
        <div className="flex items-center gap-1 border-b border-border/60 px-2 py-1.5">
          {SCOPES.map((entry) => (
            <Button
              key={entry.value}
              type="button"
              size="xs"
              variant={scope === entry.value ? 'secondary' : 'ghost'}
              aria-pressed={scope === entry.value}
              onClick={() => setScope(entry.value)}
            >
              {entry.label}
            </Button>
          ))}
        </div>
        <CommandList>
          {archivedScope ? (
            <ArchivedResults
              query={archivedQuery}
              rows={archivedRows}
              term={term}
              pending={search.trim() !== term}
              projectNames={projectNames}
              restoring={restoring}
              onOpen={handleOpenArchived}
              onRestore={(session) => void handleRestoreArchived(session)}
            />
          ) : (
            <>
              <CommandEmpty>No results found.</CommandEmpty>
              {threads.length > 0 && (
                <CommandGroup heading="Threads">
                  {threads.map((item) => (
                    <SearchRow key={item.id} item={item} onSelect={handleSelect} />
                  ))}
                </CommandGroup>
              )}
              {projects.length > 0 && (
                <CommandGroup heading="Projects">
                  {projects.map((item) => (
                    <SearchRow key={item.id} item={item} onSelect={handleSelect} />
                  ))}
                </CommandGroup>
              )}
            </>
          )}
        </CommandList>
        {archivedScope && archivedRows.length > 0 && (
          <p className="border-t border-border/60 px-3 py-2 text-[11px] text-muted-foreground">
            Enter opens a chat. If its sandbox is gone, your first message after restore starts a
            new one.
          </p>
        )}
      </Command>
    </CommandDialog>
  )
}
