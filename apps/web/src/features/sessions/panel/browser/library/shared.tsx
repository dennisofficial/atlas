'use client'

import type { ReactNode } from 'react'

import { SearchIcon, XIcon } from 'lucide-react'

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@dltech/atlas-ui/components/input-group'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@dltech/atlas-ui/components/empty'
import { Spinner } from '@dltech/atlas-ui/components/spinner'

import type { ProfileControls } from '../profile-types'

export type LibraryListProps = {
  controls: ProfileControls
  onNavigate: (url: string) => void
  address: string
}

export function libraryOriginOf(value: string): string | undefined {
  if (typeof value !== 'string' || value === '') return undefined
  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    return undefined
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined
  return parsed.origin === 'null' ? undefined : parsed.origin
}

export function libraryHostOf(origin: string): string {
  try {
    return new URL(origin).host || origin
  } catch {
    return origin
  }
}

export function libraryMatches(query: string, ...fields: string[]): boolean {
  const needle = query.trim().toLowerCase()
  if (needle === '') return true
  return fields.some((field) => field.toLowerCase().includes(needle))
}

export function LibraryScroll(props: { children: ReactNode; label: string }) {
  return (
    <section
      aria-label={props.label}
      className="max-h-80 overflow-y-auto overscroll-contain"
      tabIndex={-1}
    >
      {props.children}
    </section>
  )
}

export function LibraryRow(props: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-1 rounded-lg hover:bg-muted focus-within:bg-muted">
      {props.children}
    </div>
  )
}

export function LibraryRowButton(props: { title: string; subtitle?: string; onOpen: () => void }) {
  return (
    <button type="button" onClick={props.onOpen} className="min-w-0 flex-1 px-2 py-1.5 text-left">
      <span className="block truncate text-sm">{props.title}</span>
      {props.subtitle === undefined ? null : (
        <span className="block truncate text-xs text-muted-foreground">{props.subtitle}</span>
      )}
    </button>
  )
}

export function LibrarySearch(props: {
  label: string
  value: string
  placeholder: string
  onChange: (value: string) => void
  trailing?: ReactNode
}) {
  return (
    <div className="flex items-center gap-1.5">
      <InputGroup className="min-w-0 flex-1">
        <InputGroupAddon>
          <SearchIcon />
        </InputGroupAddon>
        <InputGroupInput
          aria-label={props.label}
          value={props.value}
          placeholder={props.placeholder}
          spellCheck={false}
          autoComplete="off"
          onChange={(event) => props.onChange(event.target.value)}
        />
        {props.value === '' ? null : (
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              type="button"
              size="icon-xs"
              aria-label={`Clear ${props.label.toLowerCase()}`}
              onClick={() => props.onChange('')}
            >
              <XIcon />
            </InputGroupButton>
          </InputGroupAddon>
        )}
      </InputGroup>
      {props.trailing}
    </div>
  )
}

export function LibraryEmpty(props: { icon: ReactNode; title: string; description: string }) {
  return (
    <Empty variant="outline">
      <EmptyHeader>
        <EmptyMedia variant="icon">{props.icon}</EmptyMedia>
        <EmptyTitle>{props.title}</EmptyTitle>
        <EmptyDescription>{props.description}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}

export function LibraryLoading(props: { label: string }) {
  return (
    <div
      aria-busy="true"
      className="flex items-center justify-center gap-2 px-2 py-8 text-sm text-muted-foreground"
    >
      <Spinner />
      <span>{props.label}</span>
    </div>
  )
}
