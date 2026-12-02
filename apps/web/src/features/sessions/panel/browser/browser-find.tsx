'use client'

import { useEffect, useRef } from 'react'
import { ChevronDownIcon, ChevronUpIcon, SearchIcon, XIcon } from 'lucide-react'

import { Button } from '@dltech/atlas-ui/components/button'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@dltech/atlas-ui/components/input-group'

import type { BrowserFindResult } from './use-browser-find'

export const FIND_EMPTY_PROMPT = 'Find in page'
export const FIND_SEARCHING = 'Searching…'
export const FIND_NO_MATCHES = 'No matches'

export function findStatusOf(args: {
  query: string
  result: BrowserFindResult | undefined
}): string {
  if (args.query === '') return FIND_EMPTY_PROMPT
  if (args.result === undefined) return FIND_SEARCHING
  if (args.result.matches === 0) return FIND_NO_MATCHES
  return `${args.result.activeMatchOrdinal} of ${args.result.matches}`
}

export function BrowserFind(props: {
  query: string
  result: BrowserFindResult | undefined
  focusNonce: number
  onQuery: (text: string) => void
  onNext: () => void
  onPrevious: () => void
  onClose: () => void
}) {
  const input = useRef<HTMLInputElement | null>(null)
  useEffect(() => {
    if (props.focusNonce === 0) return
    input.current?.focus()
    input.current?.select()
  }, [props.focusNonce])

  return (
    <div className="flex h-10 shrink-0 items-center gap-1.5 border-b px-1.5">
      <InputGroup className="min-w-0 flex-1">
        <InputGroupAddon>
          <SearchIcon />
        </InputGroupAddon>
        <InputGroupInput
          ref={input}
          aria-label="Find in page"
          value={props.query}
          placeholder={FIND_EMPTY_PROMPT}
          spellCheck={false}
          autoComplete="off"
          onChange={(event) => props.onQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              props.onClose()
              return
            }
            if (event.key !== 'Enter') return
            event.preventDefault()
            if (event.shiftKey) props.onPrevious()
            else props.onNext()
          }}
          className="font-mono text-xs"
        />
      </InputGroup>
      <span aria-live="polite" className="shrink-0 text-xs text-muted-foreground">
        {findStatusOf({ query: props.query, result: props.result })}
      </span>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Previous match"
        disabled={props.query === ''}
        onClick={props.onPrevious}
      >
        <ChevronUpIcon />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Next match"
        disabled={props.query === ''}
        onClick={props.onNext}
      >
        <ChevronDownIcon />
      </Button>
      <Button variant="ghost" size="icon-sm" aria-label="Close find" onClick={props.onClose}>
        <XIcon />
      </Button>
    </div>
  )
}
