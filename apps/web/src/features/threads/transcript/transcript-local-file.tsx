'use client'

import { fileSnapshotOf, snapshotHrefOf } from '@dltech/atlas-client/transcript'
import type { LocalFileProps } from '@dltech/atlas-ui/ai/message-response'
import type { MouseEvent } from 'react'

import { useCheckoutChoiceOptional } from '../../sessions/checkouts/checkout-choice-context'
import { ESessionFileKind } from '../../sessions/panel/context-viewer-state'
import { sessionFileTargetOf } from '../../sessions/panel/pane-open'
import { useSessionPaneOptional } from '../../sessions/panel/pane-value'
import { EAttachmentSourceState } from '../data/use-attachment-views'
import { CaptureRetry } from './capture-retry'
import { useCapturedSource } from './captured-sources'
import { useLiveFileFallback } from './live-file-fallback'

const LINK_CLASSES = 'font-medium wrap-anywhere text-link underline-offset-4 hover:underline'

const isPlainClick = (event: MouseEvent<HTMLAnchorElement>): boolean =>
  !event.defaultPrevented &&
  event.button === 0 &&
  !event.metaKey &&
  !event.ctrlKey &&
  !event.shiftKey &&
  !event.altKey

function FileState({
  path,
  label,
  children,
  retry,
  slot,
}: {
  path: string
  label: string
  children: LocalFileProps['children']
  retry?: (() => void) | undefined
  slot: string
}) {
  return (
    <span data-slot={slot} className="text-muted-foreground">
      {children}{' '}
      <span className="text-xs italic" title={path}>
        {label}
      </span>
      {retry === undefined ? null : <CaptureRetry onRetry={retry} />}
    </span>
  )
}

function CurrentFileAction({
  path,
  open,
  children,
}: {
  path: string
  open: () => void
  children: LocalFileProps['children']
}) {
  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (event.defaultPrevented) return
    event.preventDefault()
    open()
  }
  return (
    <span data-slot="local-file-live" className="text-muted-foreground">
      <button
        type="button"
        title="Open current file"
        onClick={handleClick}
        className={LINK_CLASSES}
      >
        {children}
      </button>{' '}
      <span className="text-xs italic" title={path}>
        (not cached)
      </span>
    </span>
  )
}

export function TranscriptLocalFile({ path, children }: LocalFileProps) {
  const captured = useCapturedSource(path)
  const pane = useSessionPaneOptional()
  const choice = useCheckoutChoiceOptional()
  const allowLive = useLiveFileFallback()
  if (captured === undefined) {
    const target =
      allowLive && pane !== null && !pane.readOnly
        ? sessionFileTargetOf({
            href: path,
            sessionId: pane.sessionId,
            options: choice?.options ?? [],
            selectedId: choice?.selectedId,
          })
        : undefined
    if (target === undefined || pane === null)
      return (
        <FileState path={path} label="(not cached)" slot="local-file-missing">
          {children}
        </FileState>
      )
    const open = pane.fileViewer.open
    return (
      <CurrentFileAction path={path} open={() => open(target)}>
        {children}
      </CurrentFileAction>
    )
  }
  const snapshot = fileSnapshotOf({
    attachment: captured.attachment,
    allowLive: allowLive && !pane?.readOnly,
  })
  if (snapshot && pane) {
    const handleOpen = (event: MouseEvent<HTMLAnchorElement>) => {
      if (!isPlainClick(event)) return
      event.preventDefault()
      pane.fileViewer.open({ kind: ESessionFileKind.Snapshot, snapshot })
    }
    return (
      <a
        data-slot="local-file-captured"
        href={snapshotHrefOf({ sessionId: pane.sessionId, snapshot })}
        onClick={handleOpen}
        className={LINK_CLASSES}
      >
        {children}
      </a>
    )
  }
  if (captured.status === EAttachmentSourceState.Failed)
    return (
      <FileState
        path={path}
        label="(could not load)"
        retry={captured.retry}
        slot="local-file-failed"
      >
        {children}
      </FileState>
    )
  if (captured.uri === undefined)
    return (
      <FileState path={path} label="(loading)" slot="local-file-pending">
        {children}
      </FileState>
    )
  const activate = captured.activate
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainClick(event)) return
    if (activate === undefined) return
    event.preventDefault()
    activate()
  }
  return (
    <a
      data-slot="local-file-captured"
      href={captured.uri}
      target="_blank"
      rel="noreferrer"
      onClick={handleClick}
      className={LINK_CLASSES}
    >
      {children}
    </a>
  )
}
