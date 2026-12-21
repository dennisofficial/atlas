'use client'

import type { ToolView } from '@dltech/atlas-tool-view'
import { DiffViewer } from '@dltech/atlas-ui/ai/diff-viewer'

import { viewerLinesOf } from './diff-lines'

export type ToolDiffProps = {
  view: ToolView
  label?: string | undefined
}

export function ToolDiff({ view, label }: ToolDiffProps) {
  const diff = view.detail.diff
  if (diff === undefined) return null
  return (
    <DiffViewer
      path={label ?? diff.path}
      lines={viewerLinesOf(diff)}
      added={diff.added}
      removed={diff.removed}
    />
  )
}
