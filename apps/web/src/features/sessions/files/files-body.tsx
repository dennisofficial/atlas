'use client'

import { useMemo, useState } from 'react'
import { FolderTreeIcon, SearchIcon } from 'lucide-react'

import { FileSearchResults } from '@dltech/atlas-ui/ai/file-search-results'
import { EFileChange, FileTree } from '@dltech/atlas-ui/ai/file-tree'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@dltech/atlas-ui/components/input-group'

import { nodesOf } from '@/features/threads/data/file-tree-nodes'
import { pathWithin } from '@/features/threads/data/file-tree-source'
import { EFileSearchStatus, useFileSearch } from '@/features/threads/data/use-file-search'
import { EFileTreeStatus, useFileTree } from '@/features/threads/data/use-file-tree'
import type { FileSource } from '@/features/threads/data/file-source'
import { TabPlaceholder } from '@/features/threads/panel/tab-placeholder'

import { CheckoutSelect } from '../checkouts/checkout-select'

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

export function FilesBody(props: {
  sessionId: string
  source: FileSource
  podAwake: boolean
  waking: boolean
  selectedPath: string | undefined
  onSelectFile: (path: string) => void
}) {
  const { source } = props
  const [query, setQuery] = useState('')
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
  const handleSelect = (path: string) => props.onSelectFile(path)
  const handleOpenChange = (change: { path: string; open: boolean }) =>
    setOpen({ directory: change.path, open: change.open })
  const handleQueryChange = (event: { target: { value: string } }) => setQuery(event.target.value)

  return (
    <div className="@container flex h-full flex-col p-2">
      <div data-files-tree className="flex min-h-0 flex-1 flex-col gap-2">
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
                selected={props.selectedPath}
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
    </div>
  )
}
