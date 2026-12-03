'use client'

import {
  Children,
  isValidElement,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type TouchEvent,
  type WheelEvent,
} from 'react'
import { ArrowDownIcon } from 'lucide-react'
import { VList, type VListHandle } from 'virtua'

import { Button } from '#components/button'
import { cn } from '#lib/utils'

import { readingClasses } from '../tokens'
import { LOAD_OLDER_THRESHOLD_PX, useLoadOlder } from './chat-load-older'
import { ChatSpacer } from './chat-internals/spacer'
import { useSettleAtEnd } from './chat-internals/use-settle-at-end'
import {
  EChatFollow,
  EFollowEvent,
  isAtEnd,
  isDetachingKey,
  isUpwardTouch,
  isUpwardWheel,
  isUserDriven,
  nextFollow,
  type FollowEvent,
} from './chat-follow'

export interface ChatRailApi {
  visibleIds: readonly string[]
  jumpToId: (id: string) => void
}

export interface ChatProps {
  children: ReactNode
  jumpKey?: string | null
  className?: string
  onLoadOlder?: () => Promise<number>
  fixedItemCount?: number
  topInset?: string
  renderRail?: (rail: ChatRailApi) => ReactNode
}

export interface ChatItemProps {
  id: string
  children: ReactNode
}

function isEditableTarget(target: EventTarget): boolean {
  return (
    target instanceof HTMLElement &&
    target.closest('input, textarea, [contenteditable="true"]') !== null
  )
}

const keyOf = (child: ReactNode) => (isValidElement(child) ? child.key : null)

function prependUpdateOf(args: {
  previous: ReactNode[]
  content: ReactNode[]
  fixedItemCount: number
}) {
  const { previous, content, fixedItemCount } = args
  const firstKey = keyOf(previous[fixedItemCount])
  const index = content.findIndex((child) => keyOf(child) === firstKey)
  const added = index - fixedItemCount
  const unchanged = previous.every((child, position) => {
    const nextPosition = position < fixedItemCount ? position : position + added
    return keyOf(child) === keyOf(content[nextPosition])
  })
  if (firstKey === null || added <= 0 || !unchanged) return { content, shift: false }
  return { content: content.slice(0, previous.length + added), shift: true }
}

export function Chat({
  children,
  jumpKey,
  className,
  onLoadOlder,
  fixedItemCount = 0,
  topInset,
  renderRail,
}: ChatProps) {
  const listRef = useRef<VListHandle>(null)
  const loadOlderIfNearTop = useLoadOlder({ onLoadOlder })
  const followRef = useRef(EChatFollow.Attached)
  const lastInputAtRef = useRef(Number.NEGATIVE_INFINITY)
  const touchYRef = useRef<number | null>(null)
  const pointerHeldRef = useRef(false)
  const previousJumpKey = useRef(jumpKey)
  const [detached, setDetached] = useState(false)
  const content = Children.toArray(children)
  const previousContent = useRef<ReactNode[]>(content)
  const [, commitAppend] = useState(0)
  const [visibleIds, setVisibleIds] = useState<readonly string[]>([])
  const visibleIdsRef = useRef<readonly string[]>([])
  const itemIdsRef = useRef<readonly (string | null)[]>([])
  const { rootRef, noteResize } = useSettleAtEnd({ hasContent: content.length > fixedItemCount })
  const update =
    onLoadOlder === undefined
      ? { content, shift: false }
      : prependUpdateOf({ previous: previousContent.current, content, fixedItemCount })
  useLayoutEffect(() => {
    previousContent.current = update.content
    if (update.content.length < content.length) commitAppend((version) => version + 1)
  })
  const items = [
    <ChatSpacer key="chat-top" inset={topInset} />,
    ...update.content,
    <ChatSpacer key="chat-end" />,
  ]
  useLayoutEffect(() => {
    itemIdsRef.current = update.content.map(itemIdOf)
  })

  const noteVisible = () => {
    const list = listRef.current
    if (list === null || renderRail === undefined) return
    const ids = itemIdsRef.current
    const first = list.findItemIndex(list.scrollOffset)
    const last = list.findItemIndex(list.scrollOffset + list.viewportSize)
    const from = Math.max(0, first - 1)
    const to = Math.min(ids.length - 1, last - 1)
    const next = to < from ? [] : ids.slice(from, to + 1).filter((id): id is string => id !== null)
    const current = visibleIdsRef.current
    if (current.length === next.length && current.every((id, index) => id === next[index])) return
    visibleIdsRef.current = next
    setVisibleIds(next)
  }

  const jumpToId = (id: string) => {
    const list = listRef.current
    const index = itemIdsRef.current.indexOf(id)
    if (list === null || index < 0) return
    dispatch({ type: EFollowEvent.UserScrolledUp })
    list.scrollToIndex(index + 1, { align: 'start' })
  }

  const scrollToEnd = useCallback(() => {
    listRef.current?.scrollToIndex(items.length - 1, { align: 'end' })
  }, [items.length])

  const dispatch = useCallback((event: FollowEvent) => {
    const next = nextFollow(followRef.current, event)
    followRef.current = next
    setDetached(next === EChatFollow.Detached)
  }, [])

  const followIfAttached = useCallback(() => {
    if (followRef.current !== EChatFollow.Attached) return
    scrollToEnd()
  }, [scrollToEnd])

  const loadOlderIfShort = useCallback(() => {
    const list = listRef.current
    if (!list || list.scrollSize - list.viewportSize > LOAD_OLDER_THRESHOLD_PX) return
    loadOlderIfNearTop(list.scrollOffset)
  }, [loadOlderIfNearTop])

  const handleResize = () => {
    noteResize()
    followIfAttached()
    loadOlderIfShort()
    noteVisible()
  }

  useEffect(() => {
    loadOlderIfShort()
  }, [content.length, loadOlderIfShort])

  useLayoutEffect(() => {
    scrollToEnd()
    noteVisible()
  }, [])

  useLayoutEffect(() => {
    followIfAttached()
  }, [items.length, followIfAttached])

  useEffect(() => {
    if (previousJumpKey.current === jumpKey) return
    previousJumpKey.current = jumpKey
    if (jumpKey === null || jumpKey === undefined) return
    dispatch({ type: EFollowEvent.Reattached })
    scrollToEnd()
  }, [jumpKey, scrollToEnd, dispatch])

  const noteInput = () => {
    lastInputAtRef.current = Date.now()
  }

  const detachFromInput = () => {
    noteInput()
    const list = listRef.current
    if (!list || list.scrollSize <= list.viewportSize) return
    dispatch({ type: EFollowEvent.UserScrolledUp })
  }

  const handleWheel = (event: WheelEvent<HTMLDivElement>) => {
    if (!isUpwardWheel(event.deltaY)) return noteInput()
    detachFromInput()
  }

  const handleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    noteInput()
    touchYRef.current = event.touches[0]?.clientY ?? null
  }

  const handleTouchMove = (event: TouchEvent<HTMLDivElement>) => {
    const currentY = event.touches[0]?.clientY
    const previousY = touchYRef.current
    touchYRef.current = currentY ?? null
    noteInput()
    if (currentY === undefined || previousY === null) return
    if (!isUpwardTouch({ previousY, currentY })) return
    detachFromInput()
  }

  const handleTouchEnd = () => {
    touchYRef.current = null
    noteInput()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (isEditableTarget(event.target)) return
    if (!isDetachingKey(event.key)) return noteInput()
    detachFromInput()
  }

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse' || event.target !== event.currentTarget) return
    pointerHeldRef.current = true
    const release = () => {
      pointerHeldRef.current = false
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
    }
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
    detachFromInput()
  }

  const handleScroll = (offset: number) => {
    const list = listRef.current
    if (!list) return
    loadOlderIfNearTop(offset)
    const now = Date.now()
    const userDriven = isUserDriven({
      now,
      lastInputAt: lastInputAtRef.current,
      pointerHeld: pointerHeldRef.current || touchYRef.current !== null,
    })
    if (userDriven) lastInputAtRef.current = now
    dispatch({
      type: EFollowEvent.Scrolled,
      atEnd: isAtEnd({
        scrollOffset: offset,
        viewportSize: list.viewportSize,
        scrollSize: list.scrollSize,
      }),
      userDriven,
    })
    noteVisible()
  }

  const handleJumpClick = () => {
    dispatch({ type: EFollowEvent.Reattached })
    scrollToEnd()
  }

  return (
    <div
      ref={rootRef}
      data-slot="chat"
      role="log"
      aria-label="Messages"
      className={cn(
        'relative flex size-full min-h-0 flex-col overflow-hidden data-settling:invisible',
        className,
      )}
    >
      <VList
        ref={listRef}
        data-slot="chat-viewport"
        className="size-full min-h-0 min-w-0 scroll-fade-b scrollbar-thin scrollbar-gutter-stable overscroll-contain"
        onScroll={handleScroll}
        onResize={handleResize}
        onWheel={handleWheel}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        onKeyDown={handleKeyDown}
        onPointerDown={handlePointerDown}
        shift={update.shift}
      >
        {items}
      </VList>
      <Button
        variant="outline"
        size="icon-sm"
        data-active={detached}
        onClick={handleJumpClick}
        className="absolute inset-s-1/2 bottom-4 -translate-x-1/2 transition-[translate,scale,opacity] duration-200 data-[active=false]:pointer-events-none data-[active=false]:translate-y-full data-[active=false]:scale-95 data-[active=false]:opacity-0 data-[active=true]:translate-y-0 data-[active=true]:scale-100 data-[active=true]:opacity-100"
      >
        <ArrowDownIcon />
        <span className="sr-only">Scroll to end</span>
      </Button>
      {renderRail === undefined ? null : renderRail({ visibleIds, jumpToId })}
    </div>
  )
}

const itemIdOf = (child: ReactNode): string | null =>
  isValidElement<ChatItemProps>(child) ? child.props.id : null

export function ChatItem({ id, children }: ChatItemProps) {
  return (
    <div
      data-slot="chat-item"
      data-chat-item-id={id}
      className={cn(readingClasses.measure, 'mx-auto w-full min-w-0 px-4 py-3')}
    >
      {children}
    </div>
  )
}
