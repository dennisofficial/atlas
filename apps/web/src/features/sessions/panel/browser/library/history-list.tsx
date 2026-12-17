'use client'

import { useState } from 'react'
import { HistoryIcon, Trash2Icon } from 'lucide-react'

import { Button } from '@dltech/atlas-ui/components/button'

import {
  LibraryEmpty,
  LibraryLoading,
  LibraryRow,
  LibraryRowButton,
  LibraryScroll,
  LibrarySearch,
  libraryMatches,
  type LibraryListProps,
} from './shared'

export function HistoryList({ controls, onNavigate }: LibraryListProps) {
  const [query, setQuery] = useState('')
  const [confirming, setConfirming] = useState(false)
  const { history, busy, act } = controls
  const shown = history.filter((entry) => libraryMatches(query, entry.title, entry.url))

  const handleClear = () => {
    setConfirming(false)
    void act({ kind: 'clearHistory' })
  }

  if (history.length === 0) {
    if (busy) return <LibraryLoading label="Loading history" />
    return (
      <LibraryEmpty
        icon={<HistoryIcon />}
        title="No history yet"
        description="Pages you visit while browsing appear here."
      />
    )
  }

  return (
    <div className="flex flex-col gap-2 p-1">
      <LibrarySearch
        label="Search history"
        value={query}
        placeholder="Search history"
        onChange={setQuery}
        trailing={
          confirming ? (
            <div className="flex shrink-0 items-center gap-1">
              <Button type="button" size="row" variant="destructive" onClick={handleClear}>
                Clear all
              </Button>
              <Button type="button" size="row" variant="ghost" onClick={() => setConfirming(false)}>
                Cancel
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              size="row"
              variant="ghost"
              disabled={busy}
              onClick={() => setConfirming(true)}
            >
              <Trash2Icon />
              Clear
            </Button>
          )
        }
      />
      {shown.length === 0 ? (
        <p className="px-2 py-6 text-center text-sm text-muted-foreground">
          No history matches “{query.trim()}”.
        </p>
      ) : (
        <LibraryScroll label="History">
          <ul className="flex flex-col">
            {shown.map((entry, index) => {
              const name = entry.title || entry.url
              return (
                <li key={`${entry.url}\n${entry.at}\n${index}`}>
                  <LibraryRow>
                    <LibraryRowButton
                      title={name}
                      subtitle={entry.title === '' ? undefined : entry.url}
                      onOpen={() => onNavigate(entry.url)}
                    />
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      className="mr-1"
                      aria-label={`Remove ${name} from history`}
                      title="Remove from history"
                      disabled={busy}
                      onClick={() => void act({ kind: 'forget', url: entry.url })}
                    >
                      <Trash2Icon />
                    </Button>
                  </LibraryRow>
                </li>
              )
            })}
          </ul>
        </LibraryScroll>
      )}
    </div>
  )
}
