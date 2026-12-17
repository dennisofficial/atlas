'use client'

import { BadgeCheckIcon, CircleCheckIcon, CircleXIcon, ClockIcon } from 'lucide-react'
import { Fragment } from 'react'

import {
  Avatar,
  AvatarFallback,
  AvatarGroup,
  AvatarGroupCount,
  AvatarImage,
} from '@dltech/atlas-ui/components/avatar'
import { Badge } from '@dltech/atlas-ui/components/badge'
import type {
  ProjectCommit,
  ProjectCommitAuthor,
  ProjectRecentCommits,
} from '@dltech/atlas-wire/web'

import { EQueryState, type CloudQuery } from '@/lib/use-cloud-query'

import { commitAgeOf, initialsOf } from './project-commits'

const VISIBLE_AUTHORS = 2
const SKELETON_KEYS = ['a', 'b', 'c']

function CommitAuthors({ authors }: { authors: ProjectCommitAuthor[] }) {
  const hidden = authors.length - VISIBLE_AUTHORS
  return (
    <AvatarGroup className="w-16 shrink-0" title={authors.map((author) => author.name).join(', ')}>
      {authors.slice(0, VISIBLE_AUTHORS).map((author, index) => (
        <Avatar key={`${author.name}:${index}`} size="xs">
          {author.avatarUrl === null ? null : (
            <AvatarImage src={author.avatarUrl} alt={author.name} />
          )}
          <AvatarFallback>{initialsOf(author.name)}</AvatarFallback>
        </Avatar>
      ))}
      {hidden > 0 ? <AvatarGroupCount>+{hidden}</AvatarGroupCount> : null}
    </AvatarGroup>
  )
}

function ChecksIcon({ checks }: { checks: ProjectCommit['checks'] }) {
  if (checks === 'passing') {
    return (
      <CircleCheckIcon
        role="img"
        aria-label="Checks passing"
        className="size-4 shrink-0 text-success"
      />
    )
  }
  if (checks === 'failing') {
    return (
      <CircleXIcon
        role="img"
        aria-label="Checks failing"
        className="size-4 shrink-0 text-destructive"
      />
    )
  }
  if (checks === 'pending') {
    return (
      <ClockIcon
        role="img"
        aria-label="Checks pending"
        className="size-4 shrink-0 text-muted-foreground"
      />
    )
  }
  return null
}

function CommitRow({ commit, now }: { commit: ProjectCommit; now: number }) {
  return (
    <li>
      <a
        href={commit.url}
        target="_blank"
        rel="noreferrer"
        title={commit.subject}
        className="flex items-center gap-2 rounded-md px-1 py-1.5 outline-hidden hover:bg-muted/60 focus-visible:ring-1 focus-visible:ring-ring"
      >
        <CommitAuthors authors={commit.authors} />
        <span className="min-w-0 flex-1 truncate text-xs">{commit.subject}</span>
        {commit.verified ? (
          <Badge variant="outline" className="text-success">
            <BadgeCheckIcon />
            Verified
          </Badge>
        ) : null}
        <ChecksIcon checks={commit.checks} />
        <span className="w-8 shrink-0 text-right font-mono text-xs text-muted-foreground tabular-nums">
          {commitAgeOf({ iso: commit.committedAt, now })}
        </span>
      </a>
    </li>
  )
}

function CommitList({ commits, now }: { commits: ProjectCommit[]; now: number }) {
  return (
    <ul className="flex flex-col divide-y divide-border">
      {commits.map((commit) => (
        <CommitRow key={commit.sha} commit={commit} now={now} />
      ))}
    </ul>
  )
}

function CommitsSkeleton() {
  return (
    <div role="status" aria-label="Loading recent commits" className="flex flex-col gap-2 py-1">
      {SKELETON_KEYS.map((key) => (
        <span key={key} className="h-4 animate-pulse rounded bg-muted" />
      ))}
    </div>
  )
}

function CommitsFailed({ reload }: { reload: () => void }) {
  return (
    <div className="flex items-center justify-between gap-2 py-1 text-xs text-muted-foreground">
      <span>Commits unavailable.</span>
      <button
        type="button"
        onClick={reload}
        className="underline outline-hidden hover:text-foreground"
      >
        Retry
      </button>
    </div>
  )
}

function CommitsEmpty() {
  return <p className="py-1 text-xs text-muted-foreground">No commits yet.</p>
}

function CommitsBody({ query, now }: { query: CloudQuery<ProjectRecentCommits>; now: number }) {
  if (query.state === EQueryState.Loading) return <CommitsSkeleton />
  if (query.state === EQueryState.Failed) return <CommitsFailed reload={query.reload} />
  if (query.data.commits.length === 0) return <CommitsEmpty />
  return <CommitList commits={query.data.commits} now={now} />
}

function AllCommitsLink({ url }: { url: string | null }) {
  if (url === null) return null
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="self-start text-xs text-muted-foreground underline-offset-2 outline-hidden hover:text-foreground hover:underline focus-visible:ring-1 focus-visible:ring-ring"
    >
      View all commits →
    </a>
  )
}

export function ProjectCommitsSection({
  query,
  now,
}: {
  query: CloudQuery<ProjectRecentCommits>
  now: number
}) {
  const url = query.state === EQueryState.Ready ? query.data.url : null
  return (
    <Fragment>
      <div className="flex flex-col gap-0.5">
        <p className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
          Recent commits
        </p>
        <CommitsBody query={query} now={now} />
      </div>
      <AllCommitsLink url={url} />
    </Fragment>
  )
}
