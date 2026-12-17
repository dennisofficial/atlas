'use client'

import { useEffect } from 'react'
import {
  ClockIcon,
  GlobeIcon,
  SearchIcon,
  ServerIcon,
  StarIcon,
  TriangleAlertIcon,
} from 'lucide-react'

import { cn } from '@dltech/atlas-ui/lib/utils'

import { ESuggestionKind, type AddressSuggestion } from './address-suggestions'

export const optionIdOf = (args: { listId: string; index: number }): string =>
  `${args.listId}-option-${args.index}`

const ICONS: Record<ESuggestionKind, typeof GlobeIcon> = {
  [ESuggestionKind.GoTo]: GlobeIcon,
  [ESuggestionKind.Search]: SearchIcon,
  [ESuggestionKind.Bookmark]: StarIcon,
  [ESuggestionKind.History]: ClockIcon,
  [ESuggestionKind.Port]: ServerIcon,
  [ESuggestionKind.Blocked]: TriangleAlertIcon,
}

function AddressOption(props: {
  listId: string
  index: number
  suggestion: AddressSuggestion
  active: boolean
  onActive: (index: number) => void
  onPick: (index: number) => void
}) {
  const { listId, index, suggestion, active, onActive, onPick } = props
  const Icon = ICONS[suggestion.kind]
  const disabled = suggestion.submit === null
  return (
    <button
      type="button"
      role="option"
      tabIndex={-1}
      id={optionIdOf({ listId, index })}
      aria-selected={active}
      aria-disabled={disabled || undefined}
      data-suggestion={suggestion.kind}
      onPointerDown={(event) => event.preventDefault()}
      onMouseMove={() => onActive(index)}
      onClick={() => onPick(index)}
      className={cn(
        'flex w-full min-w-0 items-center gap-1.5 rounded-lg px-1.5 py-1 text-left text-sm outline-hidden select-none',
        active ? 'bg-accent text-accent-foreground' : 'text-popover-foreground',
        disabled && 'text-muted-foreground',
      )}
    >
      <Icon
        aria-hidden
        className={cn(
          'size-4 shrink-0',
          suggestion.kind === ESuggestionKind.Blocked
            ? 'text-destructive'
            : 'text-muted-foreground',
        )}
      />
      <span className="min-w-0 flex-1 truncate">{suggestion.label}</span>
      {suggestion.detail === '' ? null : (
        <span className="ms-auto min-w-0 max-w-1/3 shrink truncate font-mono text-[0.6875rem] text-muted-foreground">
          {suggestion.detail}
        </span>
      )}
    </button>
  )
}

export function AddressOptions(props: {
  listId: string
  suggestions: readonly AddressSuggestion[]
  active: number
  onActive: (index: number) => void
  onPick: (index: number) => void
}) {
  const { listId, suggestions, active, onActive, onPick } = props
  useEffect(() => {
    if (active < 0) return
    document
      .getElementById(optionIdOf({ listId, index: active }))
      ?.scrollIntoView({ block: 'nearest' })
  }, [active, listId])
  return (
    <div
      role="listbox"
      id={listId}
      aria-label="Address suggestions"
      className="flex max-h-[min(18rem,var(--available-height))] flex-col gap-0.5 overflow-y-auto overscroll-contain"
    >
      {suggestions.map((suggestion, index) => (
        <AddressOption
          key={suggestion.id}
          listId={listId}
          index={index}
          suggestion={suggestion}
          active={index === active}
          onActive={onActive}
          onPick={onPick}
        />
      ))}
    </div>
  )
}
