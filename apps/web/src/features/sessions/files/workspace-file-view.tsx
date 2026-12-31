'use client'

import { XIcon } from 'lucide-react'
import { useMemo, useState } from 'react'

import { Button } from '@dltech/atlas-ui/components/button'

import { DownloadButton } from '@/features/sessions/downloads/download-button'
import { downloadWorkspaceFile } from '@/features/sessions/downloads/downloads'
import { EContextView, renderKindOf } from '@/features/threads/context-viewer/context-model'
import { CopyButton } from '@/features/threads/context-viewer/context-viewer'
import { FileBody } from '@/features/threads/context-viewer/file-viewer'
import { ContextViewToggle } from '@/features/threads/context-viewer/html-view'
import { fileSource, type FileSource } from '@/features/threads/data/file-source'
import { lineMarksOf } from '@/features/threads/data/line-marks'
import { usePodReadySource } from '@/features/threads/data/use-pod-ready-source'
import { useWorkspaceFile } from '@/features/threads/data/use-workspace-file'

import { podReady } from '../data/pod-attachment'
import { usePodHold } from '../data/use-pod-hold'
import { ESessionFileKind } from '../panel/context-viewer-state'
import { useSessionPaneValue } from '../panel/pane-value'
import { PathLabel } from './context-file-view'

const textOf = (loaded: ReturnType<typeof useWorkspaceFile>): string | undefined =>
  loaded.state === 'ready' && loaded.file.type === 'text' ? loaded.file.content : undefined

export function WorkspaceFileView(props: {
  sessionId: string
  checkoutId: string
  path: string
  onClose: () => void
  source?: FileSource | null
}) {
  const { status, fileViewer } = useSessionPaneValue()
  const ready = podReady(status)
  const checkoutSource = useMemo(
    () => props.source ?? fileSource({ sessionId: props.sessionId, checkoutId: props.checkoutId }),
    [props.source, props.sessionId, props.checkoutId],
  )
  const { source } = usePodReadySource({ source: checkoutSource })
  usePodHold({ sessionId: props.sessionId, active: ready })
  const loaded = useWorkspaceFile({ source, path: props.path, podAwake: ready })
  const renderKind = renderKindOf(props.path)
  const [sourcePath, setSourcePath] = useState<string | null>(null)
  const rendered = renderKind !== null && sourcePath !== props.path
  const handleViewChange = (next: EContextView) =>
    setSourcePath(next === EContextView.Source ? props.path : null)
  const handleFileLink = (path: string) =>
    fileViewer.open({ kind: ESessionFileKind.Workspace, checkoutId: props.checkoutId, path })
  const text = textOf(loaded)

  return (
    <section
      data-files-open={props.path}
      aria-label={`File ${props.path}`}
      className="flex h-full min-h-0 flex-col animate-in fade-in-0 duration-150 ease-out motion-reduce:animate-none"
    >
      <header className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-1.5">
        <PathLabel path={props.path} />
        {renderKind === null || text === undefined ? null : (
          <ContextViewToggle
            value={rendered ? EContextView.Rendered : EContextView.Source}
            onValueChange={handleViewChange}
          />
        )}
        {text === undefined ? null : <CopyButton text={text} />}
        <DownloadButton
          label="Download file"
          disabled={!ready}
          run={() =>
            downloadWorkspaceFile({
              sessionId: props.sessionId,
              checkoutId: props.checkoutId,
              path: props.path,
            })
          }
        />
        <Button variant="ghost" size="icon-sm" aria-label="Close file" onClick={props.onClose}>
          <XIcon />
        </Button>
      </header>
      <div className="min-h-0 flex-1 overflow-auto p-2">
        <FileBody
          loaded={loaded}
          path={props.path}
          marks={lineMarksOf([])}
          rendered={rendered ? renderKind : null}
          onFileLink={handleFileLink}
        />
      </div>
    </section>
  )
}
