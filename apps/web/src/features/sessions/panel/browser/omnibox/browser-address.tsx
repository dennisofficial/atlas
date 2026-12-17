'use client'

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from 'react'
import { StarIcon } from 'lucide-react'

import type { PreviewPort } from '@dltech/atlas-ui/ai/preview-browser'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@dltech/atlas-ui/components/input-group'
import { Popover, PopoverContent, PopoverTrigger } from '@dltech/atlas-ui/components/popover'

import type { BrowserLink, ProfileControls } from '../profile-types'
import {
  bookmarkableUrlOf,
  classifyAddressInput,
  EAddressInput,
  searchUrlOf,
  urlKeyOf,
} from './address-input'
import { AddressOptions, optionIdOf } from './address-options'
import { buildAddressSuggestions } from './address-suggestions'

export type BrowserAddressProps = {
  controls: ProfileControls
  address: string
  title: string
  ports: PreviewPort[]
  inputRef: Ref<HTMLInputElement>
  onNavigate: (input: string) => void
  siteControl: ReactNode
}

function attachRef(args: { to: Ref<HTMLInputElement>; node: HTMLInputElement | null }) {
  const { to, node } = args
  if (typeof to === 'function') {
    to(node)
    return
  }
  if (to !== null && to !== undefined) to.current = node
}

function savedLinkOf(args: { bookmarks: readonly BrowserLink[]; url: string }): BrowserLink | null {
  const exact = args.bookmarks.find((link) => link.url === args.url)
  if (exact !== undefined) return exact
  const key = urlKeyOf(args.url)
  return args.bookmarks.find((link) => urlKeyOf(link.url) === key) ?? null
}

export function BrowserAddress(props: BrowserAddressProps) {
  const { controls, address, title, ports, onNavigate, siteControl } = props
  const listId = useId()
  const field = useRef<HTMLInputElement | null>(null)
  const [draft, setDraft] = useState(address)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)

  const inputRef = useCallback(
    (node: HTMLInputElement | null) => {
      field.current = node
      attachRef({ to: props.inputRef, node })
    },
    [props.inputRef],
  )

  useEffect(() => {
    if (document.activeElement === field.current && field.current !== null) return
    setDraft(address)
  }, [address])

  const suggestions = useMemo(
    () =>
      buildAddressSuggestions({
        input: draft,
        bookmarks: controls.bookmarks,
        history: controls.history,
        ports,
        pristine: draft === address,
      }),
    [address, controls.bookmarks, controls.history, draft, ports],
  )
  const index = active < 0 ? -1 : Math.min(active, Math.max(suggestions.length - 1, 0))
  const showing = open && suggestions.length > 0
  const bookmarkUrl = bookmarkableUrlOf(address)
  const saved =
    bookmarkUrl === null ? null : savedLinkOf({ bookmarks: controls.bookmarks, url: bookmarkUrl })

  const navigate = useCallback(
    (input: string) => {
      const text = input.trim()
      if (text === '') return
      setOpen(false)
      onNavigate(text)
    },
    [onNavigate],
  )

  const pick = (at: number) => {
    const suggestion = suggestions[at]
    if (suggestion === undefined || suggestion.submit === null) return
    navigate(suggestion.submit)
  }

  const commit = () => {
    if (showing && index >= 0) {
      pick(index)
      return
    }
    const state = classifyAddressInput(draft)
    if (state === EAddressInput.Navigable) navigate(draft)
    if (state === EAddressInput.Search) navigate(searchUrlOf(draft))
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    commit()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      if (event.nativeEvent.isComposing) return
      event.preventDefault()
      commit()
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (suggestions.length === 0) return
      setOpen(true)
      const down = event.key === 'ArrowDown'
      setActive((held) => {
        const count = suggestions.length
        if (held < 0) return down ? 0 : count - 1
        return down ? (held + 1) % count : (held - 1 + count) % count
      })
      return
    }
    if (showing && event.key === 'Home') {
      event.preventDefault()
      setActive(0)
      return
    }
    if (showing && event.key === 'End') {
      event.preventDefault()
      setActive(suggestions.length - 1)
      return
    }
    if (event.key === 'Tab') {
      setOpen(false)
      return
    }
    if (event.key !== 'Escape') return
    if (open) {
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
      return
    }
    setDraft(address)
    field.current?.blur()
  }

  const handleBookmark = () => {
    if (bookmarkUrl === null) return
    void controls.act(
      saved === null
        ? { kind: 'bookmark', url: bookmarkUrl, title: title.trim() || bookmarkUrl }
        : { kind: 'unbookmark', url: saved.url },
    )
  }

  return (
    <Popover open={showing} onOpenChange={setOpen}>
      <div className="relative flex min-w-0 flex-1 items-center">
        <form className="min-w-0 flex-1" onSubmit={handleSubmit}>
          <InputGroup>
            {siteControl === null || siteControl === undefined ? null : (
              <InputGroupAddon>{siteControl}</InputGroupAddon>
            )}
            <InputGroupInput
              ref={inputRef}
              aria-label="Address"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={showing}
              aria-controls={showing ? listId : undefined}
              aria-activedescendant={
                showing && index >= 0 ? optionIdOf({ listId, index }) : undefined
              }
              value={draft}
              placeholder="Port, path, URL or search"
              spellCheck={false}
              autoComplete="off"
              onFocus={(event) => {
                event.target.select()
                setActive(-1)
                setOpen(true)
              }}
              onChange={(event) => {
                setDraft(event.target.value)
                setActive(-1)
                setOpen(true)
              }}
              onBlur={() => {
                setDraft(address)
                setActive(-1)
              }}
              onKeyDown={handleKeyDown}
              className="font-mono text-xs"
            />
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                size="icon-xs"
                aria-label={saved === null ? 'Add bookmark' : 'Remove bookmark'}
                aria-pressed={saved !== null}
                title={saved === null ? 'Add bookmark' : 'Remove bookmark'}
                disabled={bookmarkUrl === null}
                onClick={handleBookmark}
              >
                <StarIcon className={saved === null ? undefined : 'fill-current'} />
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
        </form>
        <PopoverTrigger
          nativeButton={false}
          render={
            <div
              aria-hidden
              inert
              tabIndex={-1}
              className="pointer-events-none absolute inset-x-0 bottom-0 h-0"
            />
          }
        />
      </div>
      <PopoverContent
        aria-label="Address suggestions"
        initialFocus={false}
        finalFocus={false}
        align="start"
        sideOffset={6}
        size="sm"
        className="w-(--anchor-width) min-w-[min(22rem,var(--available-width))]"
      >
        <AddressOptions
          listId={listId}
          suggestions={suggestions}
          active={index}
          onActive={setActive}
          onPick={pick}
        />
      </PopoverContent>
    </Popover>
  )
}
