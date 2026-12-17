'use client'

import { useState } from 'react'
import { BookmarkIcon, Trash2Icon } from 'lucide-react'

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

export function BookmarkList({ controls, onNavigate }: LibraryListProps) {
  const [query, setQuery] = useState('')
  const { bookmarks, busy, act } = controls
  const shown = bookmarks.filter((bookmark) => libraryMatches(query, bookmark.title, bookmark.url))

  if (bookmarks.length === 0) {
    if (busy) return <LibraryLoading label="Loading bookmarks" />
    return (
      <LibraryEmpty
        icon={<BookmarkIcon />}
        title="No bookmarks yet"
        description="Bookmarks you save while browsing appear here."
      />
    )
  }

  return (
    <div className="flex flex-col gap-2 p-1">
      <LibrarySearch
        label="Search bookmarks"
        value={query}
        placeholder="Search bookmarks"
        onChange={setQuery}
      />
      {shown.length === 0 ? (
        <p className="px-2 py-6 text-center text-sm text-muted-foreground">
          No bookmarks match “{query.trim()}”.
        </p>
      ) : (
        <LibraryScroll label="Bookmarks">
          <ul className="flex flex-col">
            {shown.map((bookmark) => {
              const name = bookmark.title || bookmark.url
              return (
                <li key={bookmark.url}>
                  <LibraryRow>
                    <LibraryRowButton
                      title={name}
                      subtitle={bookmark.title === '' ? undefined : bookmark.url}
                      onOpen={() => onNavigate(bookmark.url)}
                    />
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      className="mr-1"
                      aria-label={`Remove bookmark ${name}`}
                      disabled={busy}
                      onClick={() => void act({ kind: 'unbookmark', url: bookmark.url })}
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
