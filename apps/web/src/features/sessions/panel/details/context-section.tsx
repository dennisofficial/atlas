'use client'

import { useMemo, useState } from 'react'

import { FileTree } from '@dltech/atlas-ui/ai/file-tree'

import { useContextMirror, useContextMirrorRefresh } from '../../data/context-files'
import { recallContextOpen, rememberContextOpen } from '../pane-memory'
import { useSessionPaneValue } from '../pane-value'
import { contextFileNodesOf } from './context-file-nodes'
import { EmptyLine, SectionHead } from './rows'
import { Reveal } from './reveal'

type MirrorFile = { path: string }

export function SessionContextSection(props: {
  onOpenFile: (path: string) => void
  selectedPath?: string | undefined
}) {
  const { sessionId, contextChanged, turnEnds } = useSessionPaneValue()
  const mirror = useContextMirror(sessionId)
  useContextMirrorRefresh({ sessionId, changed: contextChanged, turnEnds })
  const [open, setOpen] = useState<readonly string[]>(() => recallContextOpen(sessionId))
  const handleToggle = (path: string) => {
    const next = open.includes(path) ? open.filter((held) => held !== path) : [...open, path]
    setOpen(next)
    rememberContextOpen({ sessionId, open: next })
  }

  return (
    <Reveal
      open={mirror.isError || (!mirror.isPending && (mirror.data?.files.length ?? 0) > 0)}
      section
    >
      <section data-session-context aria-label="Context" className="flex flex-col">
        <SectionHead title="Context" />
        <ContextMirrorBody
          state={mirror.isPending ? 'loading' : mirror.isError ? 'failed' : 'ready'}
          files={mirror.data?.files ?? []}
          open={open}
          selectedPath={props.selectedPath}
          onToggle={handleToggle}
          onOpenFile={props.onOpenFile}
        />
      </section>
    </Reveal>
  )
}

export function ContextMirrorBody(props: {
  state: 'loading' | 'failed' | 'ready'
  files: readonly MirrorFile[]
  open: readonly string[]
  selectedPath?: string | undefined
  onToggle: (path: string) => void
  onOpenFile: (path: string) => void
}) {
  const nodes = useMemo(() => contextFileNodesOf({ files: props.files }), [props.files])
  const handleOpenChange = (change: { path: string }) => props.onToggle(change.path)
  if (props.state === 'loading') return null
  if (props.state === 'failed') return <EmptyLine>Context unavailable</EmptyLine>
  if (props.files.length === 0) return null
  return (
    <FileTree
      nodes={nodes}
      selected={props.selectedPath}
      onSelect={props.onOpenFile}
      open={[...props.open]}
      onOpenChange={handleOpenChange}
    />
  )
}
