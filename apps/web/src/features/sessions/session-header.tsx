'use client'

import { Bell, GitBranch, Globe, InfoIcon, PanelRightIcon } from 'lucide-react'

import type { CrewRoster, CrewRow } from '@dltech/atlas-plugin-crew/client'
import type { PreviewItem } from '@dltech/atlas-plugin-services/client'
import type { ShellRoster } from '@dltech/atlas-plugin-shells/client'

import { NamingTitle } from '@dltech/atlas-ui/ai/naming-title'
import { Badge } from '@dltech/atlas-ui/components/badge'
import { Button } from '@dltech/atlas-ui/components/button'
import { Popover, PopoverContent, PopoverTrigger } from '@dltech/atlas-ui/components/popover'
import { SidebarTrigger } from '@dltech/atlas-ui/components/sidebar'

import {
  PullRequestChecks,
  PullRequestConflict,
  PullRequestIcon,
} from '@/features/shell/thread-pr-presentation'
import { EHeaderState, STATE_LABEL } from '@/features/threads/data/header-model'
import type { PullRequestEntry, SubscriptionRow } from '@dltech/atlas-session-details'
import { pinnedPullRequestOf } from '@/features/threads/data/pull-request-entries'

import { RenameAction } from '@/features/shell/rename-action'

import { HeaderCrew } from './crew-panel'
import { HeaderShells } from './shell-tails'

const BADGE_VARIANT: Record<EHeaderState, 'destructive' | 'default' | 'secondary'> = {
  [EHeaderState.Failed]: 'destructive',
  [EHeaderState.PodFailed]: 'destructive',
  [EHeaderState.PodStarting]: 'secondary',
  [EHeaderState.NeedsYou]: 'default',
  [EHeaderState.Running]: 'secondary',
  [EHeaderState.Idle]: 'secondary',
}

function HeaderPullRequest({ pinned, count }: { pinned: PullRequestEntry; count: number }) {
  return (
    <span
      data-session-pr
      className="flex h-5 shrink-0 items-center gap-1.5 rounded-full bg-secondary px-2 text-xs text-muted-foreground"
    >
      <PullRequestIcon entry={pinned} />
      <a
        href={pinned.url}
        target="_blank"
        rel="noreferrer"
        className="font-mono underline-offset-2 hover:underline"
      >
        #{pinned.number}
      </a>
      <PullRequestConflict entry={pinned} />
      <PullRequestChecks entry={pinned} />
      {count > 1 ? (
        <span role="img" className="font-mono" aria-label={`${count - 1} more pull requests`}>
          +{count - 1}
        </span>
      ) : null}
    </span>
  )
}

function HeaderSubscriptions({ count, onOpen }: { count: number; onOpen?: () => void }) {
  const label = `${count} ${count === 1 ? 'subscription' : 'subscriptions'}`
  return (
    <Button
      data-session-subscriptions
      variant="ghost"
      size="sm"
      title={label}
      aria-label={label}
      className="text-xs text-muted-foreground tabular-nums"
      onClick={onOpen}
    >
      <Bell className="size-3" aria-hidden />
      <span className="font-mono">{count}</span>
    </Button>
  )
}

export function PreviewLinks({
  previews,
  onOpenPreview,
}: {
  previews: readonly PreviewItem[]
  onOpenPreview: (url: string) => void
}) {
  return (
    <ul data-preview-links className="flex flex-col gap-1.5">
      {previews.map((preview) => (
        <li key={preview.serviceId} className="flex min-w-0 items-baseline gap-2">
          <button
            type="button"
            title={preview.url}
            className="min-w-0 flex-1 cursor-pointer truncate text-left underline-offset-2 hover:underline"
            onClick={() => onOpenPreview(preview.url)}
          >
            {preview.label}
          </button>
          <span className="shrink-0 font-mono text-xs text-muted-foreground">:{preview.port}</span>
        </li>
      ))}
    </ul>
  )
}

function HeaderPreviews({
  previews,
  onOpenPreview,
}: {
  previews: readonly PreviewItem[]
  onOpenPreview: (url: string) => void
}) {
  return (
    <Popover>
      <PopoverTrigger
        data-session-previews
        aria-label="Previews"
        title={previews.map((preview) => `${preview.label}:${preview.port}`).join(', ')}
        render={
          <Button
            variant="ghost"
            size="sm"
            className="text-xs text-muted-foreground tabular-nums"
          />
        }
      >
        <Globe className="size-3" aria-hidden />
        <span className="font-mono">{previews.length}</span>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80">
        <PreviewLinks previews={previews} onOpenPreview={onOpenPreview} />
      </PopoverContent>
    </Popover>
  )
}

const HEADER_TOGGLE =
  'hidden text-muted-foreground md:inline-flex aria-expanded:bg-accent aria-expanded:text-foreground dark:aria-expanded:bg-accent'

export function SessionHeader({
  sessionId,
  state,
  routineId = null,
  title,
  naming,
  branch,
  entries,
  subscriptions,
  shells,
  shellTails,
  crew,
  crewRows,
  previews,
  paneCollapsed = false,
  onTogglePane,
  onOpenPane,
  detailsOpen = false,
  onToggleDetails,
  onOpenDetails,
  onOpenPreview,
}: {
  sessionId: string
  state: EHeaderState
  routineId?: string | null
  title: string | null
  naming: boolean
  branch: string | undefined
  entries: readonly PullRequestEntry[]
  subscriptions: readonly SubscriptionRow[]
  shells: ShellRoster
  shellTails: Readonly<Record<string, string>>
  crew: CrewRoster
  crewRows: readonly CrewRow[]
  previews: readonly PreviewItem[]
  paneCollapsed?: boolean
  onTogglePane?: () => void
  onOpenPane?: () => void
  detailsOpen?: boolean
  onToggleDetails?: () => void
  onOpenDetails?: () => void
  onOpenPreview: (url: string) => void
}) {
  const pinned = pinnedPullRequestOf(entries)
  return (
    <header
      data-chrome="titlebar"
      className="absolute inset-x-0 top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-3 bg-background/70 px-2 backdrop-blur-md md:px-4"
    >
      <div className="flex min-w-0 items-center gap-2">
        <SidebarTrigger aria-label="Open navigation" />
        <h1 className="min-w-0 truncate text-sm font-medium">
          <NamingTitle title={title} naming={naming} fallback="Session" />
        </h1>
        <RenameAction sessionId={sessionId} title={title} />
        {routineId === null ? null : (
          <Badge variant="secondary" data-session-routine className="text-muted-foreground">
            routine
          </Badge>
        )}
      </div>
      <div className="flex min-w-0 items-center gap-2">
        {branch === undefined ? null : (
          <Badge
            variant="secondary"
            data-session-branch
            title={branch}
            className="hidden min-w-0 shrink text-muted-foreground sm:inline-flex"
          >
            <GitBranch aria-hidden />
            <span className="truncate font-mono">{branch}</span>
          </Badge>
        )}
        {pinned === undefined ? null : <HeaderPullRequest pinned={pinned} count={entries.length} />}
        {subscriptions.length === 0 ? null : (
          <HeaderSubscriptions count={subscriptions.length} onOpen={onOpenDetails} />
        )}
        {shells.running === 0 ? null : (
          <HeaderShells shells={shells} tails={shellTails} sessionId={sessionId} />
        )}
        {crew.total === 0 ? null : (
          <HeaderCrew roster={crew} rows={crewRows} sessionId={sessionId} />
        )}
        {previews.length === 0 ? null : (
          <HeaderPreviews previews={previews} onOpenPreview={onOpenPreview} />
        )}
        <Badge
          variant={BADGE_VARIANT[state]}
          className={
            state === EHeaderState.Idle ||
            state === EHeaderState.Running ||
            state === EHeaderState.PodStarting
              ? 'text-muted-foreground'
              : undefined
          }
        >
          {STATE_LABEL[state]}
        </Badge>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Session details"
          aria-expanded={detailsOpen}
          className={HEADER_TOGGLE}
          onClick={onToggleDetails}
        >
          <InfoIcon />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={paneCollapsed ? 'Open tools' : 'Close tools'}
          aria-expanded={!paneCollapsed}
          className={HEADER_TOGGLE}
          onClick={onTogglePane}
        >
          <PanelRightIcon />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Open panel"
          className="md:hidden"
          onClick={onOpenPane}
        >
          <PanelRightIcon />
        </Button>
      </div>
    </header>
  )
}
