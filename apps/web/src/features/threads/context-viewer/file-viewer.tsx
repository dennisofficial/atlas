'use client'

import { bytesOfBase64 } from '@dltech/atlas-client/settings'
import { CodeViewer } from '@dltech/atlas-ui/ai/code-viewer'
import { languageOfPath } from '@dltech/atlas-ui/lib/language-of-path'
import { useEffect, useState } from 'react'

import type { FileContent } from '@dltech/atlas-protocol'

import { MediaView } from '@/features/sessions/media/media-view'

import { lineMarksOf } from '../data/line-marks'
import type { LoadedWorkspaceFile } from '../data/use-workspace-file'
import type { ERenderKind } from './context-model'
import { Notice } from './context-viewer'
import { RenderedFile } from './rendered-file'

function useMediaUrl(file: Extract<FileContent, { type: 'media' }>): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    const objectUrl = URL.createObjectURL(
      new Blob([bytesOfBase64(file.base64)], { type: file.mime }),
    )
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [file.base64, file.mime])
  return url
}

function MediaBody(props: { file: Extract<FileContent, { type: 'media' }> }) {
  const url = useMediaUrl(props.file)
  if (url === null) return null
  return <MediaView kind={props.file.kind} src={url} alt={props.file.path} />
}

export function FileBody(props: {
  loaded: LoadedWorkspaceFile
  path: string
  marks: ReturnType<typeof lineMarksOf>
  rendered: ERenderKind | null
  onFileLink?: (path: string) => void
}) {
  const { loaded, path, marks, rendered, onFileLink } = props
  if (loaded.state === 'loading') return <Notice>Reading file…</Notice>
  if (loaded.state === 'failed') return <Notice>File unavailable</Notice>
  if (loaded.file.type === 'refused') return <Notice>{loaded.file.reason}</Notice>
  if (loaded.file.type === 'media') return <MediaBody file={loaded.file} />
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1">
        {rendered === null ? (
          <CodeViewer
            path={path}
            content={loaded.file.content}
            language={languageOfPath(path)}
            marks={marks}
          />
        ) : (
          <RenderedFile
            kind={rendered}
            content={loaded.file.content}
            path={path}
            onFileLink={onFileLink}
          />
        )}
      </div>
      {loaded.file.truncated ? <Notice>Truncated</Notice> : null}
    </div>
  )
}
