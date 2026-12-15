'use client'

import { ArchiveIcon, ArrowLeftIcon, SearchIcon } from 'lucide-react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useState } from 'react'

import { Button, buttonVariants } from '@dltech/atlas-ui/components/button'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@dltech/atlas-ui/components/input-group'

import { THREADS } from '@/features/shell/fixtures/app'

export function ArchivedSessionsView() {
  const { projectId } = useParams<{ projectId: string }>()
  const [search, setSearch] = useState('')
  const [global, setGlobal] = useState(false)
  const term = search.trim().toLowerCase()
  const sessions = THREADS.filter(
    (thread) =>
      (global || thread.projectId === projectId) && thread.title.toLowerCase().includes(term),
  )

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-8 sm:px-7 sm:py-12">
        <Link
          href="/projects"
          className="flex w-fit items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-3.5" aria-hidden /> All projects
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="truncate text-xl font-medium tracking-tight">
            {global ? 'All projects' : projectId}
            <span className="ml-2 text-sm font-normal text-muted-foreground">Archived</span>
          </h1>
          <Button variant="ghost" size="sm" onClick={() => setGlobal(!global)}>
            <SearchIcon data-icon="inline-start" aria-hidden />
            {global ? `Search ${projectId}` : 'Search all projects'}
          </Button>
        </div>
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
        {sessions.length === 0 ? (
          <div className="flex flex-col items-start gap-2 py-12 text-sm text-muted-foreground">
            <ArchiveIcon className="size-5" aria-hidden />
            {term ? (
              <>
                <p>No archived chats match “{search.trim()}”.</p>
                <Button variant="outline" size="sm" onClick={() => setSearch('')}>
                  Clear search
                </Button>
              </>
            ) : (
              <p>No archived chats in {projectId}. Chats you archive will appear here.</p>
            )}
          </div>
        ) : (
          <>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Open a chat to read it. If its sandbox is gone, your first message after restore
              starts a new one.
            </p>
            <ul className="flex flex-col divide-y divide-border/60">
              {sessions.map((session) => (
                <li key={session.id} className="flex items-start gap-3 py-3">
                  <ArchiveIcon
                    className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                    aria-hidden
                  />
                  <Link
                    href={`/threads/${session.id}`}
                    className="flex min-w-0 flex-1 flex-col gap-1 hover:[&_span:first-child]:underline"
                  >
                    <span className="truncate text-sm font-medium">{session.title}</span>
                    <span className="text-xs text-muted-foreground">
                      Archived {session.updated}
                    </span>
                  </Link>
                  <Link
                    href={`/sessions/${session.id}`}
                    className={buttonVariants({ size: 'sm', variant: 'outline' })}
                    aria-label={`Restore ${session.title}`}
                  >
                    Restore
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  )
}
