'use client'

import { XIcon } from 'lucide-react'

import { Button } from '@dltech/atlas-ui/components/button'
import type { ChangedFile as ChangedFileEntry } from '@dltech/atlas-protocol'

import { DownloadButton } from '@/features/sessions/downloads/download-button'
import { downloadChangedFile } from '@/features/sessions/downloads/downloads'

import { DiffBody } from './diff-body'
import { useLiveChangedFile } from './live-changed-file'
import { PathLabel } from '../files/context-file-view'

export function ChangedFileView(props: {
  sessionId: string
  checkoutId: string
  file: ChangedFileEntry
  onClose: () => void
}) {
  const live = useLiveChangedFile({ checkoutId: props.checkoutId, file: props.file })
  const showTotals = live.state !== 'gone' && (live.file.additions > 0 || live.file.deletions > 0)
  return (
    <section
      data-changed-file-view={props.file.path}
      aria-label={`Changed file ${props.file.path}`}
      className="flex h-full min-h-0 flex-col animate-in fade-in-0 duration-150 ease-out motion-reduce:animate-none"
    >
      <header className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-1.5">
        <PathLabel path={props.file.path} />
        {showTotals ? (
          <span
            data-changed-file-totals
            className="inline-flex items-baseline gap-2 font-mono text-xs tabular-nums"
          >
            {live.file.additions > 0 ? (
              <span className="text-diff-add-foreground">+{live.file.additions}</span>
            ) : null}
            {live.file.deletions > 0 ? (
              <span className="text-diff-remove-foreground">−{live.file.deletions}</span>
            ) : null}
          </span>
        ) : null}
        {live.state === 'gone' || live.file.currentHash === null ? null : (
          <DownloadButton
            label="Download file"
            run={() =>
              downloadChangedFile({
                sessionId: props.sessionId,
                checkoutId: props.checkoutId,
                path: props.file.path,
              })
            }
          />
        )}
        <Button variant="ghost" size="icon-sm" aria-label="Close file" onClick={props.onClose}>
          <XIcon />
        </Button>
      </header>
      {live.state === 'gone' ? (
        <p data-changed-file-gone className="px-3 py-2 text-xs text-muted-foreground">
          This file is no longer changed.
        </p>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <DiffBody
            sessionId={props.sessionId}
            checkoutId={props.checkoutId}
            file={live.file}
            fill
            embedded
          />
        </div>
      )}
    </section>
  )
}
