'use client'

import { XIcon } from 'lucide-react'

import { Button } from '@dltech/atlas-ui/components/button'
import type { ChangedFile as ChangedFileEntry } from '@dltech/atlas-protocol'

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
  return (
    <section
      data-changed-file-view={props.file.path}
      aria-label={`Changed file ${props.file.path}`}
      className="flex h-full min-h-0 flex-col animate-in fade-in-0 duration-150 ease-out motion-reduce:animate-none"
    >
      <header className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-1.5">
        <PathLabel path={props.file.path} />
        <Button variant="ghost" size="icon-sm" aria-label="Close file" onClick={props.onClose}>
          <XIcon />
        </Button>
      </header>
      {live.state === 'gone' ? (
        <p data-changed-file-gone className="px-3 py-2 text-xs text-muted-foreground">
          This file is no longer changed.
        </p>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden p-2">
          <DiffBody
            sessionId={props.sessionId}
            checkoutId={props.checkoutId}
            file={live.file}
            fill
          />
        </div>
      )}
    </section>
  )
}
