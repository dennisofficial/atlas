'use client'

import { DiffViewer, type DiffLine } from '@dltech/atlas-ui/ai/diff-viewer'
import { type ChangedFile as ChangedFileEntry, EChangeFileStatus } from '@dltech/atlas-protocol'
import { contextMediaKindOf } from '@dltech/atlas-core'
import { cn } from '@dltech/atlas-ui/lib/utils'
import { type SyntheticEvent, useEffect, useRef, useState } from 'react'

import { byteSizeLabel } from '@dltech/atlas-session-details'
import { MediaBody } from './media-body'
import { binaryLabel, renameLabel, workingTreeFileOf } from './rows'
import { type ChangedFileState, useChangedFile } from './use-changed-file'

export const ROW_HEIGHT = 20
export const OVERSCAN = 20
export const DEFAULT_VIEWPORT = 384

// Chrome scroll anchoring re-pins the scroll to a reused row when the top spacer grows,
// which fires another scroll and runs the window to the end of the diff.
// https://developer.mozilla.org/en-US/docs/Web/CSS/overflow-anchor
const NO_SCROLL_ANCHORING = { overflowAnchor: 'none' } as const

export function visibleSliceOf(args: { total: number; scrollTop: number; viewport: number }): {
  start: number
  end: number
} {
  if (args.total === 0) return { start: 0, end: 0 }
  const first = Math.floor(args.scrollTop / ROW_HEIGHT)
  const last = Math.ceil((args.scrollTop + args.viewport) / ROW_HEIGHT)
  return {
    start: Math.max(0, first - OVERSCAN),
    end: Math.min(args.total, last + OVERSCAN),
  }
}

function VirtualDiff(args: {
  file: ChangedFileEntry
  lines: DiffLine[]
  fill: boolean
  embedded: boolean
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewport, setViewport] = useState(DEFAULT_VIEWPORT)
  useEffect(() => {
    const node = scroller.current
    if (node === null) return undefined
    const measure = (): void => {
      if (node.clientHeight > 0) setViewport(node.clientHeight)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [args.fill])
  const { start, end } = visibleSliceOf({ total: args.lines.length, scrollTop, viewport })
  const handleScroll = (event: SyntheticEvent<HTMLDivElement>) =>
    setScrollTop(event.currentTarget.scrollTop)
  return (
    <div
      ref={scroller}
      onScroll={handleScroll}
      style={NO_SCROLL_ANCHORING}
      data-diff-scroll={args.lines.length}
      data-diff-window={`${start}:${end}`}
      className={args.fill ? 'min-h-0 flex-1 overflow-auto' : 'max-h-96 overflow-auto'}
    >
      <div style={{ height: start * ROW_HEIGHT }} aria-hidden />
      <DiffViewer
        path={args.file.path}
        lines={args.lines.slice(start, end)}
        added={args.file.additions}
        removed={args.file.deletions}
        embedded={args.embedded}
      />
      <div style={{ height: (args.lines.length - end) * ROW_HEIGHT }} aria-hidden />
    </div>
  )
}

function Body({ state }: { state: ChangedFileState }) {
  if (state.status === 'loading') {
    return (
      <p role="status" className="text-xs text-muted-foreground">
        Loading diff…
      </p>
    )
  }
  if (state.status === 'failed') {
    return <p className="text-xs text-muted-foreground">{state.message}</p>
  }
  if (state.status === 'idle') {
    return <p className="text-xs text-muted-foreground">No diff to show for this file.</p>
  }
  return null
}

export function DiffBody(args: {
  sessionId: string
  checkoutId: string
  file: ChangedFileEntry
  fill?: boolean
  embedded?: boolean
}) {
  const working = workingTreeFileOf(args.file)
  const mediaKind = contextMediaKindOf(args.file.path)
  const state = useChangedFile({
    sessionId: args.sessionId,
    checkoutId: args.checkoutId,
    file: args.file,
  })
  const rename = renameLabel(working)
  const deleted = args.file.status === EChangeFileStatus.Deleted
  const binary = args.file.binary && mediaKind === null
  const fill = args.fill ?? false
  const embedded = args.embedded ?? false
  const notices = (
    <>
      {rename === null ? null : (
        <p className="text-xs text-muted-foreground" data-diff-rename>
          {rename}
        </p>
      )}
      {deleted ? (
        <p className="text-xs text-muted-foreground" data-diff-deleted>
          Deleted file
        </p>
      ) : null}
      {mediaKind === null || args.file.size === null ? null : (
        <p className="text-xs text-muted-foreground" data-diff-media-size>
          {byteSizeLabel(args.file.size)}
        </p>
      )}
      {binary ? (
        <p className="text-xs text-muted-foreground" data-diff-binary>
          {binaryLabel(working)}
        </p>
      ) : mediaKind === null ? (
        <Body state={state} />
      ) : (
        <MediaBody
          sessionId={args.sessionId}
          checkoutId={args.checkoutId}
          file={args.file}
          kind={mediaKind}
        />
      )}
    </>
  )
  const hasNotice =
    rename !== null || deleted || binary || mediaKind !== null || state.status !== 'ready'
  const shownNotices = embedded ? (
    hasNotice ? (
      <div className="px-3 py-2">{notices}</div>
    ) : null
  ) : (
    notices
  )
  return (
    <div
      data-diff-body={args.file.path}
      className={cn('flex flex-col', fill && 'min-h-0 flex-1', !embedded && 'gap-1.5')}
    >
      {shownNotices}
      {binary || mediaKind !== null || state.status !== 'ready' ? null : (
        <VirtualDiff file={args.file} lines={state.lines} fill={fill} embedded={embedded} />
      )}
    </div>
  )
}
