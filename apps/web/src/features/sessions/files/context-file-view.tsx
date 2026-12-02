'use client'

import { ArrowLeftIcon, DownloadIcon, XIcon } from 'lucide-react'
import { useState } from 'react'

import { CodeViewer } from '@dltech/atlas-ui/ai/code-viewer'
import { ImageZoom } from '@dltech/atlas-ui/ai/image-zoom'
import { Button, buttonVariants } from '@dltech/atlas-ui/components/button'
import { languageOfPath } from '@dltech/atlas-ui/lib/language-of-path'

import type { ContextMirrorFile } from '@dltech/atlas-protocol'

import {
  EContextView,
  fileSizeLabelOf,
  renderKindOf,
} from '@/features/threads/context-viewer/context-model'
import { CopyButton, Notice } from '@/features/threads/context-viewer/context-viewer'
import { ContextViewToggle } from '@/features/threads/context-viewer/html-view'
import { RenderedFile } from '@/features/threads/context-viewer/rendered-file'
import { lineMarksOf } from '@/features/threads/data/line-marks'

import { useContextFile, useContextMirrorRefresh } from '../data/context-files'
import { useSessionPaneValue } from '../panel/pane-value'

function TextBody(props: {
  path: string
  content: string
  rendered: boolean
  onFileLink: (path: string) => void
}) {
  const renderKind = renderKindOf(props.path)
  if (props.rendered && renderKind !== null) {
    return (
      <RenderedFile
        kind={renderKind}
        content={props.content}
        path={props.path}
        onFileLink={props.onFileLink}
      />
    )
  }
  return (
    <CodeViewer
      path={props.path}
      content={props.content}
      language={languageOfPath(props.path)}
      marks={lineMarksOf([])}
    />
  )
}

function ImageBody(props: { file: Extract<ContextMirrorFile, { type: 'image' }> }) {
  return <ImageZoom src={props.file.url} alt={props.file.path} />
}

function BinaryBody(props: { file: Extract<ContextMirrorFile, { type: 'binary' }> }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-1 text-center">
      <p className="text-sm text-foreground">No preview for this file</p>
      <p className="text-xs text-muted-foreground">
        {props.file.mime}, {fileSizeLabelOf(props.file.bytes)}
      </p>
    </div>
  )
}

function VideoBody(props: { file: Extract<ContextMirrorFile, { type: 'video' }> }) {
  return (
    <div data-media-stage className="flex h-full min-h-0 items-center justify-center">
      {/* biome-ignore lint/a11y/useMediaCaption: a mirrored context file carries no caption track */}
      <video
        src={props.file.url}
        controls
        preload="metadata"
        playsInline
        className="max-h-full max-w-full object-contain"
      />
    </div>
  )
}

function AudioBody(props: { file: Extract<ContextMirrorFile, { type: 'audio' }> }) {
  return (
    <div data-media-stage className="flex h-full items-center justify-center">
      {/* biome-ignore lint/a11y/useMediaCaption: a mirrored context file carries no caption track */}
      <audio src={props.file.url} controls className="w-full max-w-xl" />
    </div>
  )
}

function FileActions(props: { file: ContextMirrorFile | undefined }) {
  const { file } = props
  if (file === undefined || file.type === 'pending') return null
  if (file.type === 'text') return <CopyButton text={file.content} />
  return (
    <a
      href={file.downloadUrl}
      download
      aria-label={`Download ${file.path}`}
      title={`Download, ${fileSizeLabelOf(file.bytes)}`}
      className={buttonVariants({ variant: 'ghost', size: 'icon-sm' })}
    >
      <DownloadIcon />
    </a>
  )
}

function ContextFileBody(props: {
  file: ContextMirrorFile
  rendered: boolean
  onFileLink: (path: string) => void
}) {
  const { file } = props
  if (file.type === 'pending') return <Notice>Not mirrored yet</Notice>
  if (file.type === 'image') return <ImageBody file={file} />
  if (file.type === 'binary') return <BinaryBody file={file} />
  if (file.type === 'video') return <VideoBody file={file} />
  if (file.type === 'audio') return <AudioBody file={file} />
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1">
        <TextBody
          path={file.path}
          content={file.content}
          rendered={props.rendered}
          onFileLink={props.onFileLink}
        />
      </div>
      {file.truncated ? <Notice>Truncated</Notice> : null}
    </div>
  )
}

export enum EFileDismiss {
  Back = 'back',
  Close = 'close',
}

export function PathLabel(props: { path: string }) {
  const slash = props.path.lastIndexOf('/')
  const folder = slash === -1 ? '' : props.path.slice(0, slash + 1)
  const name = props.path.slice(slash + 1)
  return (
    <p className="min-w-0 flex-1 truncate font-mono text-xs">
      <span className="text-muted-foreground">{folder}</span>
      <span className="text-foreground">{name}</span>
    </p>
  )
}

export function ContextFileView(props: {
  sessionId: string
  path: string
  onBack: () => void
  dismiss?: EFileDismiss
}) {
  const { contextChanged, turnEnds, fileViewer } = useSessionPaneValue()
  useContextMirrorRefresh({ sessionId: props.sessionId, changed: contextChanged, turnEnds })
  const query = useContextFile({ sessionId: props.sessionId, path: props.path })
  const file = query.data?.file
  const renderKind = renderKindOf(props.path)
  const [sourcePath, setSourcePath] = useState<string | null>(null)
  const rendered = renderKind !== null && sourcePath !== props.path
  const handleViewChange = (next: EContextView) =>
    setSourcePath(next === EContextView.Source ? props.path : null)
  const closes = props.dismiss === EFileDismiss.Close

  return (
    <section data-context-file={props.path} className="flex h-full min-h-0 flex-col">
      <header className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2">
        {closes ? (
          <PathLabel path={props.path} />
        ) : (
          <>
            <Button variant="ghost" size="sm" onClick={props.onBack}>
              <ArrowLeftIcon />
              Back
            </Button>
            <p className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">
              Context, {props.path}
            </p>
          </>
        )}
        {file?.type !== 'text' || renderKind === null ? null : (
          <ContextViewToggle
            value={rendered ? EContextView.Rendered : EContextView.Source}
            onValueChange={handleViewChange}
          />
        )}
        <FileActions file={file} />
        {closes ? (
          <Button variant="ghost" size="icon-sm" aria-label="Close file" onClick={props.onBack}>
            <XIcon />
          </Button>
        ) : null}
      </header>
      <div className="min-h-0 flex-1 overflow-auto p-2">
        {query.isPending ? <Notice>Reading file…</Notice> : null}
        {query.isError ? <Notice>File unavailable</Notice> : null}
        {file === undefined ? null : (
          <ContextFileBody file={file} rendered={rendered} onFileLink={fileViewer.view} />
        )}
      </div>
    </section>
  )
}
