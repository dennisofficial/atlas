'use client'

import { useEffect, useMemo, useState } from 'react'
import { FolderTreeIcon, SearchIcon, XIcon } from 'lucide-react'

import { FileSearchResults } from '@dltech/atlas-ui/ai/file-search-results'
import { EFileChange, FileTree } from '@dltech/atlas-ui/ai/file-tree'
import { Button } from '@dltech/atlas-ui/components/button'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@dltech/atlas-ui/components/input-group'
import { cn } from '@dltech/atlas-ui/lib/utils'

import { EContextView, renderKindOf } from '@/features/threads/context-viewer/context-model'
import { CopyButton } from '@/features/threads/context-viewer/context-viewer'
import { FileBody } from '@/features/threads/context-viewer/file-viewer'
import { ContextViewToggle } from '@/features/threads/context-viewer/html-view'
import type { FileSource } from '@/features/threads/data/file-source'
import { nodesOf } from '@/features/threads/data/file-tree-nodes'
import { pathWithin } from '@/features/threads/data/file-tree-source'
import { lineMarksOf } from '@/features/threads/data/line-marks'
import { EFileSearchStatus, useFileSearch } from '@/features/threads/data/use-file-search'
import { EFileTreeStatus, useFileTree } from '@/features/threads/data/use-file-tree'
import {
  type LoadedWorkspaceFile,
  useWorkspaceFile,
} from '@/features/threads/data/use-workspace-file'
import { TabPlaceholder } from '@/features/threads/panel/tab-placeholder'

import { CheckoutSelect } from '../checkouts/checkout-select'
import { PathLabel } from './context-file-view'
import { recallSelectedFile, rememberSelectedFile } from './files-memory'

export function Notice(args: { title: string; description: string }) {
  return (
    <TabPlaceholder
      icon={<FolderTreeIcon aria-hidden />}
      title={args.title}
      description={args.description}
    />
  )
}

export function Loading(args: { waking: boolean }) {
  return (
    <div className="flex h-full p-4">
      <p role="status" className="text-sm text-muted-foreground">
        {args.waking ? 'Waking the pod…' : 'Loading files…'}
      </p>
    </div>
  )
}

const textOf = (loaded: LoadedWorkspaceFile): string | undefined =>
  loaded.state === 'ready' && loaded.file.type !== 'refused' ? loaded.file.content : undefined

function OpenFile(props: { path: string; loaded: LoadedWorkspaceFile; onClose: () => void }) {
  const renderKind = renderKindOf(props.path)
  const [sourcePath, setSourcePath] = useState<string | null>(null)
  const rendered = renderKind !== null && sourcePath !== props.path
  const handleViewChange = (next: EContextView) =>
    setSourcePath(next === EContextView.Source ? props.path : null)
  const text = textOf(props.loaded)

  return (
    <section
      data-files-open={props.path}
      aria-label={`File ${props.path}`}
      className="flex min-h-0 flex-1 animate-in flex-col overflow-hidden rounded-lg ring-1 ring-border fade-in-0 duration-150 ease-out motion-reduce:animate-none"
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
        <Button variant="ghost" size="icon-sm" aria-label="Close file" onClick={props.onClose}>
          <XIcon />
        </Button>
      </header>
      <div className="min-h-0 flex-1 overflow-auto p-2">
        <FileBody
          loaded={props.loaded}
          path={props.path}
          marks={lineMarksOf([])}
          rendered={rendered ? renderKind : null}
        />
      </div>
    </section>
  )
}

export function FilesBody(props: {
  sessionId: string
  source: FileSource
  podAwake: boolean
  waking: boolean
  openPath: string | undefined
  onOpened: () => void
}) {
  const { source } = props
  const [selected, setSelectedState] = useState(
    () => props.openPath ?? recallSelectedFile(props.sessionId),
  )
  const [query, setQuery] = useState('')
  const { openPath, onOpened } = props
  const select = (path: string | undefined) => {
    setSelectedState(path)
    rememberSelectedFile({ sessionId: props.sessionId, path })
  }
  useEffect(() => {
    if (openPath === undefined) return
    setSelectedState(openPath)
    rememberSelectedFile({ sessionId: props.sessionId, path: openPath })
    onOpened()
  }, [openPath, onOpened, props.sessionId])
  const {
    view: tree,
    open,
    setOpen,
  } = useFileTree({
    source,
    podAwake: props.podAwake,
    threadId: props.sessionId,
  })
  const search = useFileSearch({ source, query })
  const loaded = useWorkspaceFile({
    source,
    path: selected ?? '',
    podAwake: props.podAwake && selected !== undefined,
  })
  const changes = useMemo(() => {
    const map = new Map<string, EFileChange>()
    if (tree.status !== EFileTreeStatus.Ready) return map
    for (const [directory, entries] of tree.listings) {
      for (const entry of entries) {
        if (entry.changed === true)
          map.set(pathWithin({ directory, name: entry.name }), EFileChange.Modified)
      }
    }
    return map
  }, [tree])
  const nodes = useMemo(
    () =>
      tree.status === EFileTreeStatus.Ready
        ? nodesOf({ listings: tree.listings, changes, ignored: new Set() })
        : [],
    [tree, changes],
  )
  const handleSelect = (path: string) => select(path === selected ? undefined : path)
  const handleClose = () => select(undefined)
  const handleOpenChange = (change: { path: string; open: boolean }) =>
    setOpen({ directory: change.path, open: change.open })
  const handleQueryChange = (event: { target: { value: string } }) => setQuery(event.target.value)

  return (
    <div className="@container flex h-full flex-col p-2">
      <div className="flex min-h-0 flex-1 flex-col gap-2 @min-[40rem]:flex-row">
        <div
          data-files-tree
          className={cn(
            'flex min-h-0 flex-1 flex-col gap-2',
            selected !== undefined && '@min-[40rem]:w-72 @min-[40rem]:flex-none',
          )}
        >
          <CheckoutSelect />
          <InputGroup>
            <InputGroupAddon>
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput
              type="text"
              aria-label="Search files by name"
              placeholder="Search files"
              value={query}
              onChange={handleQueryChange}
            />
          </InputGroup>
          <div className="min-h-0 flex-1 overflow-auto">
            {query.trim() === '' ? (
              tree.status === EFileTreeStatus.Failed ? (
                <Notice title="Files unavailable" description={tree.message} />
              ) : props.waking && nodes.length === 0 ? (
                <Loading waking />
              ) : (
                <FileTree
                  nodes={nodes}
                  selected={selected}
                  onSelect={handleSelect}
                  open={open}
                  onOpenChange={handleOpenChange}
                />
              )
            ) : search.status === EFileSearchStatus.Ready ? (
              <FileSearchResults
                hits={search.paths}
                active={0}
                listId="files-search"
                onSelect={handleSelect}
                onActiveChange={() => undefined}
              />
            ) : null}
          </div>
        </div>
        {selected === undefined ? null : (
          <OpenFile key={selected} path={selected} loaded={loaded} onClose={handleClose} />
        )}
      </div>
    </div>
  )
}
