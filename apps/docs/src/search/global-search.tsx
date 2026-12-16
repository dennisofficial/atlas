'use client'

import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from '@dltech/atlas-ui/components/dialog'
import { Kbd } from '@dltech/atlas-ui/components/kbd'
import { Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { SearchPanel } from './search-panel'
import type { SearchEntry } from './types'

const QUICKSTARTS: SearchEntry[] = [
  {
    url: '/cloud',
    product: 'Atlas Cloud',
    title: 'Use Atlas Cloud',
    excerpt: 'Create a project, connect a repository and send your first task.',
    keywords: ['cloud', 'get started', 'project', 'session'],
  },
  {
    url: '/sdk/getting-started',
    product: 'Agent SDK',
    title: 'Get started with the SDK',
    excerpt: 'Install @byatlas/agent-sdk and run your first agent.',
    keywords: ['sdk', 'install', 'getting started', 'agent-sdk'],
  },
  {
    url: '/sdk/reference',
    product: 'Agent SDK',
    title: 'API reference',
    excerpt: 'Every export of @byatlas/agent-sdk with its types and options.',
    keywords: ['reference', 'api', 'exports', 'types'],
  },
]

export function GlobalSearch() {
  const [open, setOpen] = useState(false)
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleKey(event: globalThis.KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setOpen((value) => !value)
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [])

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        aria-label="Search docs"
        className="flex h-9 w-full items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm whitespace-nowrap text-muted-foreground hover:text-foreground"
      >
        <Search aria-hidden className="size-4 shrink-0" />
        <span className="hidden sm:inline">Search docs</span>
        <Kbd className="ml-auto hidden sm:flex">⌘ K</Kbd>
      </DialogTrigger>
      <DialogContent
        initialFocus={() => panel.current?.querySelector('input') ?? false}
        className="top-[12dvh] translate-y-0 sm:max-w-xl max-h-[80dvh]"
      >
        <DialogTitle className="sr-only">Search all documentation</DialogTitle>
        <div ref={panel}>
          <SearchPanel
            variant="dialog"
            tasks={QUICKSTARTS}
            autoFocus
            onNavigate={() => setOpen(false)}
          />
        </div>
      </DialogContent>
    </Dialog>
  )
}
