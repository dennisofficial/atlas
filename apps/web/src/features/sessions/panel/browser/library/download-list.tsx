'use client'

import { DownloadIcon, FolderOpenIcon, PauseIcon, PlayIcon, Trash2Icon, XIcon } from 'lucide-react'

import { Button } from '@dltech/atlas-ui/components/button'
import { Progress } from '@dltech/atlas-ui/components/progress'
import { formatBytes } from '@dltech/atlas-client/settings'

import { EDownloadAction, EDownloadState, type BrowserDownload } from '../profile-types'
import { LibraryEmpty, LibraryLoading, LibraryScroll, type LibraryListProps } from './shared'

const ACTIVE: ReadonlySet<EDownloadState> = new Set([
  EDownloadState.Progressing,
  EDownloadState.Paused,
])

const isLive = (download: BrowserDownload): boolean =>
  ACTIVE.has(download.state) || download.canResume === true

const STATE_LABELS: Record<EDownloadState, string> = {
  [EDownloadState.Progressing]: 'Downloading',
  [EDownloadState.Paused]: 'Paused',
  [EDownloadState.Interrupted]: 'Interrupted',
  [EDownloadState.Cancelled]: 'Cancelled',
  [EDownloadState.Completed]: 'Completed',
}

export function downloadPercentOf(download: BrowserDownload): number | null {
  if (download.state === EDownloadState.Completed) return 100
  if (download.total <= 0) return null
  return Math.min(100, Math.max(0, Math.round((download.received / download.total) * 100)))
}

export function downloadDetailOf(download: BrowserDownload): string {
  const state = STATE_LABELS[download.state]
  if (download.total <= 0) return state
  const amount = `${formatBytes(download.received)} of ${formatBytes(download.total)}`
  const percent = downloadPercentOf(download)
  return percent === null ? `${amount}, ${state}` : `${amount}, ${state} ${percent}%`
}

export function DownloadList({ controls }: LibraryListProps) {
  const { downloads, busy, act } = controls
  const acting = (id: string, action: EDownloadAction) => {
    void act({ kind: 'download', id, action })
  }

  if (downloads.length === 0) {
    if (busy) return <LibraryLoading label="Loading downloads" />
    return (
      <LibraryEmpty
        icon={<DownloadIcon />}
        title="No downloads yet"
        description="Files you download while browsing appear here."
      />
    )
  }

  return (
    <LibraryScroll label="Downloads">
      <ul className="flex flex-col p-1">
        {downloads.map((download) => {
          const live = isLive(download)
          const percent = downloadPercentOf(download)
          return (
            <li key={download.id} className="flex flex-col gap-1.5 rounded-lg px-2 py-2">
              <div className="flex items-center gap-1">
                <span className="min-w-0 flex-1 truncate text-sm">
                  {download.name || 'Untitled download'}
                </span>
                {download.state === EDownloadState.Progressing ? (
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Pause ${download.name}`}
                    disabled={busy}
                    onClick={() => acting(download.id, EDownloadAction.Pause)}
                  >
                    <PauseIcon />
                  </Button>
                ) : null}
                {download.canResume === true ? (
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Resume ${download.name}`}
                    disabled={busy}
                    onClick={() => acting(download.id, EDownloadAction.Resume)}
                  >
                    <PlayIcon />
                  </Button>
                ) : null}
                {live ? (
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Cancel ${download.name}`}
                    disabled={busy}
                    onClick={() => acting(download.id, EDownloadAction.Cancel)}
                  >
                    <XIcon />
                  </Button>
                ) : null}
                {download.path === undefined ? null : (
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Show ${download.name} in Finder`}
                    disabled={busy}
                    onClick={() => acting(download.id, EDownloadAction.Reveal)}
                  >
                    <FolderOpenIcon />
                  </Button>
                )}
                {live ? null : (
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Remove ${download.name}`}
                    disabled={busy}
                    onClick={() => acting(download.id, EDownloadAction.Remove)}
                  >
                    <Trash2Icon />
                  </Button>
                )}
              </div>
              {live ? (
                <Progress
                  value={percent}
                  aria-label={`${download.name} progress`}
                  className="w-full"
                />
              ) : null}
              <span className="truncate text-xs text-muted-foreground">
                {downloadDetailOf(download)}
              </span>
            </li>
          )
        })}
      </ul>
    </LibraryScroll>
  )
}
