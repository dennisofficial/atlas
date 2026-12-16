'use client'

import { Kbd } from '@dltech/atlas-ui/components/kbd'
import {
  ArrowUpRight,
  ChevronRight,
  Cloud,
  CodeXml,
  FileText,
  Search,
  SearchX,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { searchKeyAction } from './navigation'
import type { SearchEntry } from './types'
import { useDocsSearch } from './use-docs-search'

export type SearchPanelProps = {
  variant: 'dialog' | 'directory'
  tasks?: SearchEntry[]
  autoFocus?: boolean
  onNavigate?: () => void
}

function iconFor(entry: SearchEntry) {
  if (entry.product === 'Atlas Cloud') return Cloud
  if (entry.product === 'Agent SDK') return CodeXml
  return FileText
}

export function SearchPanel({ variant, tasks, autoFocus = false, onNavigate }: SearchPanelProps) {
  const hold = useRef(false)
  const search = useDocsSearch({ initial: tasks, hold })
  const [active, setActive] = useState(-1)
  const input = useRef<HTMLInputElement>(null)
  const compact = variant === 'dialog'
  const asked = search.query.trim()
  const searching = Boolean(asked)
  const results = search.results
  const selected = active < 0 && asked ? 0 : active

  useEffect(() => {
    hold.current = active >= 0
  }, [active])

  useEffect(() => {
    if (autoFocus) input.current?.focus()
  }, [autoFocus])

  function handleQuery(value: string) {
    search.setQuery(value)
    setActive(-1)
  }

  function handleClear() {
    search.clear()
    setActive(-1)
    input.current?.focus()
  }

  function go(entry: SearchEntry) {
    onNavigate?.()
    window.location.assign(entry.url)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Enter' && (search.loading || search.error)) {
      event.preventDefault()
      return
    }
    const action = searchKeyAction({
      key: event.key,
      count: results.length,
      active: selected,
      variant,
    })
    if (action.type === 'none') return
    event.preventDefault()
    if (action.type === 'clear') {
      handleClear()
      return
    }
    if (action.type === 'move') {
      setActive(action.index)
      document
        .getElementById(`${variant}-result-${action.index}`)
        ?.scrollIntoView({ block: 'nearest' })
      return
    }
    const entry = results[action.index]
    if (entry !== undefined) go(entry)
  }

  return (
    <div className="w-full">
      <label
        className={
          compact
            ? 'flex items-center gap-3 border-b border-border pb-4 pr-6'
            : 'my-7 flex items-center gap-3 rounded-xl border border-border bg-card p-4 shadow-sm focus-within:ring-1 focus-within:ring-ring'
        }
      >
        <Search aria-hidden className="size-5 shrink-0 text-foreground/75" />
        <input
          ref={input}
          role="combobox"
          aria-label={compact ? 'Search all documentation' : 'Find a task'}
          aria-expanded={searching}
          aria-controls={`${variant}-results`}
          aria-activedescendant={
            asked && selected >= 0 ? `${variant}-result-${selected}` : undefined
          }
          aria-autocomplete="list"
          value={search.query}
          onChange={(event) => handleQuery(event.target.value)}
          onFocus={() => search.prepare()}
          onKeyDown={handleKeyDown}
          placeholder={
            compact ? 'Search Atlas Cloud and Agent SDK' : 'Search tasks, questions or code…'
          }
          className="min-w-0 flex-1 bg-transparent text-base outline-none"
        />
        {search.query ? (
          <button
            type="button"
            aria-label="Clear search"
            onClick={handleClear}
            className="shrink-0 text-muted-foreground hover:text-foreground"
          >
            {compact ? <span className="mr-2 text-xs">Clear</span> : <X className="size-4" />}
          </button>
        ) : null}
      </label>

      {compact ? (
        <p className="mt-4 mb-2 text-xs font-medium text-muted-foreground">
          {asked ? 'Search results' : 'Quickstarts'}
        </p>
      ) : null}

      <div aria-live="polite" className="sr-only">
        {results.length} results
      </div>

      {asked && search.loading ? (
        <p role="status" className="py-7 text-center text-sm text-muted-foreground">
          Searching…
        </p>
      ) : null}

      {asked && search.error ? (
        <div role="alert" className="py-7 text-center">
          <p className="font-medium">Search is unavailable.</p>
          <p className="mt-1 text-sm text-muted-foreground">Check your connection and try again.</p>
          <button
            type="button"
            onClick={() => search.prepare()}
            className="mt-4 text-sm underline underline-offset-4"
          >
            Retry
          </button>
        </div>
      ) : null}

      {asked && results.length === 0 && !search.loading && !search.error ? (
        <div className="py-7 text-center">
          <SearchX aria-hidden className="mx-auto mb-3 size-6" />
          <p className="break-words font-medium">No results for “{search.query}”</p>
          <p className="mt-1 text-sm text-muted-foreground">Try “repository” or “createAgent”.</p>
          <button
            type="button"
            onClick={handleClear}
            className="mt-4 text-sm underline underline-offset-4"
          >
            Show all tasks
          </button>
        </div>
      ) : null}

      <div id={`${variant}-results`} role="listbox" aria-label="Search results">
        {results.map((entry, position) => {
          const Icon = iconFor(entry)
          return (
            <a
              key={entry.url}
              href={entry.url}
              id={`${variant}-result-${position}`}
              role="option"
              aria-selected={selected === position}
              onClick={() => onNavigate?.()}
              className={`group flex items-center gap-3 hover:bg-muted ${
                compact ? 'rounded-lg px-2.5 py-2.5' : 'border-b border-border py-4'
              } ${selected === position ? 'bg-muted text-foreground' : ''}`}
            >
              <span
                aria-hidden
                className={
                  compact ? 'text-foreground/90' : 'rounded-xl bg-muted p-2.5 text-foreground/90'
                }
              >
                <Icon className="size-[18px]" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2">
                  <span className="font-medium">{entry.title}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{entry.product}</span>
                </span>
                {asked ? (
                  <span className="mt-1.5 block text-sm leading-5 text-muted-foreground">
                    {entry.excerpt}
                  </span>
                ) : null}
              </span>
              {asked ? (
                <ArrowUpRight aria-hidden className="size-4 shrink-0" />
              ) : (
                <ChevronRight aria-hidden className="size-4 shrink-0" />
              )}
            </a>
          )
        })}
      </div>

      {compact ? (
        <div className="mt-2 hidden gap-5 border-t border-border pt-3 text-xs text-muted-foreground sm:flex">
          <span>
            <Kbd>↑</Kbd> <Kbd>↓</Kbd> Navigate
          </span>
          <span>
            <Kbd>↵</Kbd> Open
          </span>
          <span>
            <Kbd>Esc</Kbd> Close
          </span>
        </div>
      ) : null}
    </div>
  )
}
