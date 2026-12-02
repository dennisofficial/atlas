'use client'

import type { ContextMediaKind } from '@dltech/atlas-core'
import type { ChangedFile as ChangedFileEntry } from '@dltech/atlas-protocol'

import { MediaView } from '../media/media-view'
import { type SignedSide, useChangedMedia } from './use-changed-media'

function SideStage(props: { signed: SignedSide; kind: ContextMediaKind; path: string }) {
  const { state } = props.signed
  if (state.status === 'loading') {
    return (
      <p role="status" className="text-xs text-muted-foreground">
        Loading preview…
      </p>
    )
  }
  if (state.status === 'failed')
    return <p className="text-xs text-muted-foreground">{state.message}</p>
  if (state.status === 'absent') return null
  return (
    <MediaView kind={props.kind} src={state.url} alt={props.path} onError={props.signed.renew} />
  )
}

function MediaSide(props: {
  side: 'before' | 'after'
  label: string | null
  kind: ContextMediaKind
  path: string
  signed: SignedSide
}) {
  return (
    <figure data-diff-media-side={props.side} className="flex min-h-0 flex-col gap-1">
      {props.label === null ? null : (
        <figcaption className="text-xs text-muted-foreground">{props.label}</figcaption>
      )}
      <div className="flex h-80 items-center justify-center overflow-hidden rounded-lg bg-muted">
        <SideStage signed={props.signed} kind={props.kind} path={props.path} />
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
  const { before, after } = useChangedMedia({
    sessionId: props.sessionId,
    checkoutId: props.checkoutId,
    file: props.file,
  })
  const hasBefore = before.state.status !== 'absent'
  const hasAfter = after.state.status !== 'absent'
  if (!hasBefore && !hasAfter) {
    return <p className="text-xs text-muted-foreground">No preview to show for this file.</p>
  }
  return (
    <div
      data-diff-media={props.file.path}
      className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto"
    >
      {hasBefore ? (
        <MediaSide
          side="before"
          label="Before"
          kind={props.kind}
          path={props.file.path}
          signed={before}
        />
      ) : null}
      {hasAfter ? (
        <MediaSide
          side="after"
          label={hasBefore ? 'After' : null}
          kind={props.kind}
          path={props.file.path}
          signed={after}
        />
      ) : null}
    </div>
  )
}
