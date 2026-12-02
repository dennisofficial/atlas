'use client'

import type { ChangedFile as ChangedFileEntry } from '@dltech/atlas-protocol'

import type { ContextMediaKind } from '@dltech/atlas-core'

import { MediaView } from '../media/media-view'
import { useChangedMedia } from './use-changed-media'

function MediaSide(props: {
  side: 'before' | 'after'
  label: string | null
  kind: ContextMediaKind
  path: string
  src: string
}) {
  return (
    <figure data-diff-media-side={props.side} className="flex min-h-0 flex-col gap-1">
      {props.label === null ? null : (
        <figcaption className="text-xs text-muted-foreground">{props.label}</figcaption>
      )}
      <div className="flex h-80 items-center justify-center overflow-hidden rounded-lg bg-muted">
        <MediaView kind={props.kind} src={props.src} alt={props.path} />
      </div>
    </figure>
  )
}

export function MediaBody(props: {
  sessionId: string
  checkoutId: string
  file: ChangedFileEntry
  kind: ContextMediaKind
}) {
  const state = useChangedMedia({
    sessionId: props.sessionId,
    checkoutId: props.checkoutId,
    file: props.file,
  })
  if (state.status === 'loading') {
    return (
      <p role="status" className="text-xs text-muted-foreground">
        Loading preview…
      </p>
    )
  }
  if (state.status === 'failed') {
    return <p className="text-xs text-muted-foreground">{state.message}</p>
  }
  if (state.status === 'idle') {
    return <p className="text-xs text-muted-foreground">No preview to show for this file.</p>
  }
  return (
    <div
      data-diff-media={props.file.path}
      className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto"
    >
      {state.before === null ? null : (
        <MediaSide
          side="before"
          label="Before"
          kind={props.kind}
          path={props.file.path}
          src={state.before}
        />
      )}
      {state.after === null ? null : (
        <MediaSide
          side="after"
          label={state.before === null ? null : 'After'}
          kind={props.kind}
          path={props.file.path}
          src={state.after}
        />
      )}
    </div>
  )
}
