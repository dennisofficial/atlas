'use client'

import { DownloadIcon, XIcon } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import type { FileSnapshot } from '@dltech/atlas-client/transcript'
import { Button } from '@dltech/atlas-ui/components/button'

import { EContextView, renderKindOf } from '@/features/threads/context-viewer/context-model'
import { CopyButton, Notice } from '@/features/threads/context-viewer/context-viewer'
import { ContextViewToggle } from '@/features/threads/context-viewer/html-view'
import { openFreshUrl } from '@/features/threads/data/open-fresh-url'

import type { CheckoutChoice } from '../checkouts/checkout-choice-context'
import { useCheckoutChoiceOptional } from '../checkouts/checkout-choice-context'
import { ESessionFileKind } from '../panel/context-viewer-state'
import { sessionFileTargetOf } from '../panel/pane-open'
import { useSessionPaneValue } from '../panel/pane-value'
import { ContextFileBody, PathLabel } from './context-file-view'
import { fetchSnapshotDownloadUrl, useSnapshotPreview } from './snapshot-preview'

const latestTargetOf = (args: {
  snapshot: FileSnapshot
  sessionId: string
  choice: CheckoutChoice | null
  readOnly: boolean | undefined
}) => {
  if (args.readOnly === true) return undefined
  if (args.snapshot.source === undefined) return undefined
  return sessionFileTargetOf({
    href: args.snapshot.source,
    sessionId: args.sessionId,
    options: args.choice?.options ?? [],
    selectedId: args.choice?.selectedId,
  })
}

export function SnapshotFileView(props: {
  sessionId: string
  snapshot: FileSnapshot
  onClose: () => void
}) {
  const { readOnly, fileViewer } = useSessionPaneValue()
  const choice = useCheckoutChoiceOptional()
  const query = useSnapshotPreview({
    uploadId: props.snapshot.uploadId,
    name: props.snapshot.name,
  })
  const file = query.data?.file
  const path = file?.path ?? props.snapshot.name
  const pathname = query.data?.pathname
  const renderKind = renderKindOf(path)
  const [sourcePath, setSourcePath] = useState<string | null>(null)
  const rendered = renderKind !== null && sourcePath !== path
  const handleViewChange = (next: EContextView) =>
    setSourcePath(next === EContextView.Source ? path : null)
  const latest = latestTargetOf({
    snapshot: props.snapshot,
    sessionId: props.sessionId,
    choice,
    readOnly,
  })
  const handleOpenLatest = () => {
    if (latest !== undefined) fileViewer.open(latest)
  }
  const handleFileLink = (path: string) => {
    if (latest?.kind === ESessionFileKind.Context || latest?.kind === ESessionFileKind.Workspace) {
      fileViewer.open({ ...latest, path })
    }
  }
  const [downloading, setDownloading] = useState(false)
  const handleDownload = () => {
    if (pathname === undefined) return
    setDownloading(true)
    openFreshUrl({
      resolve: async () => {
        const url = await fetchSnapshotDownloadUrl({ sessionId: props.sessionId, pathname }).catch(
          () => undefined,
        )
        setDownloading(false)
        if (!url) toast.error('Could not download the saved file')
        return url
      },
    })
  }

  return (
    <section
      data-snapshot-file={props.snapshot.uploadId}
      aria-label={`Saved file ${props.snapshot.name}`}
      className="@container flex h-full min-h-0 flex-col animate-in fade-in-0 duration-150 ease-out motion-reduce:animate-none"
    >
      <header className="flex shrink-0 flex-wrap items-center gap-1 border-b border-border px-3 py-1.5 @min-[38rem]:gap-2">
        <PathLabel path={path} />
        <span
          data-snapshot-saved
          title="The saved version from this message"
          className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground"
        >
          Saved
        </span>
        <div className="order-last flex w-full flex-wrap items-center justify-end gap-1 @min-[38rem]:order-none @min-[38rem]:w-auto @min-[38rem]:gap-2">
          {file?.type !== 'text' || renderKind === null ? null : (
            <div className="mr-auto">
              <ContextViewToggle
                value={rendered ? EContextView.Rendered : EContextView.Source}
                onValueChange={handleViewChange}
              />
            </div>
          )}
          {file?.type === 'text' ? <CopyButton text={file.content} /> : null}
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Download saved version"
            title="Download saved version"
            disabled={pathname === undefined || downloading}
            aria-busy={downloading}
            onClick={handleDownload}
          >
            <DownloadIcon />
          </Button>
          {latest === undefined ? null : (
            <Button variant="ghost" size="sm" onClick={handleOpenLatest}>
              Open latest
            </Button>
          )}
        </div>
        <Button variant="ghost" size="icon-sm" aria-label="Close file" onClick={props.onClose}>
          <XIcon />
        </Button>
      </header>
      <div className="min-h-0 flex-1 overflow-auto p-2">
        {query.isPending ? <Notice>Reading saved file…</Notice> : null}
        {query.isError ? (
          <div className="flex flex-col items-start gap-2">
            <Notice>File unavailable</Notice>
            <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
              Retry
            </Button>
          </div>
        ) : null}
        {file === undefined ? null : (
          <ContextFileBody
            file={
              file.type === 'text' && latest && 'path' in latest && latest.path.endsWith(file.path)
                ? { ...file, path: latest.path }
                : file
            }
            rendered={rendered}
            onFileLink={handleFileLink}
          />
        )}
      </div>
    </section>
  )
}
