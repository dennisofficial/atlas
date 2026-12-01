'use client'

import type { LocalFileProps } from '@dltech/atlas-ui/ai/message-response'
import type { MouseEvent } from 'react'

import { EAttachmentSourceState } from '../data/use-attachment-views'
import { CaptureRetry } from './capture-retry'
import { useCapturedSource } from './captured-sources'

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

export function TranscriptLocalFile({ path, children }: LocalFileProps) {
  const captured = useCapturedSource(path)
  if (captured === undefined)
    return (
      <FileState path={path} label="(not cached)" slot="local-file-missing">
        {children}
      </FileState>
    )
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
    if (event.defaultPrevented || event.button !== 0) return
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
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
      className="font-medium wrap-anywhere text-link underline-offset-4 hover:underline"
    >
      {children}
    </a>
  )
}
