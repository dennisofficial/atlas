'use client'

import { CodeViewer } from '@dltech/atlas-ui/ai/code-viewer'
import { languageOfPath } from '@dltech/atlas-ui/lib/language-of-path'

import { lineMarksOf } from '../data/line-marks'
import type { LoadedWorkspaceFile } from '../data/use-workspace-file'
import type { ERenderKind } from './context-model'
import { Notice } from './context-viewer'
import { RenderedFile } from './rendered-file'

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
