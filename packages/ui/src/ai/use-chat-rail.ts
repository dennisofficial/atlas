'use client'

import {
  isValidElement,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react'
import type { VListHandle } from 'virtua'

export interface ChatRailApi {
  visibleIds: readonly string[]
  jumpToId: (id: string) => boolean
}

export function useChatRail(params: {
  listRef: RefObject<VListHandle | null>
  content: readonly ReactNode[]
  active: boolean
  onJumpAway: () => void
}) {
  const { listRef, content, active, onJumpAway } = params
  const [visibleIds, setVisibleIds] = useState<readonly string[]>([])
  const visibleIdsRef = useRef<readonly string[]>([])
  const itemIdsRef = useRef<readonly (string | null)[]>([])

  useLayoutEffect(() => {
    itemIdsRef.current = content.map(itemIdOf)
  })

  const noteVisible = () => {
    const list = listRef.current
    if (list === null || !active) return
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

  const jumpToId = (id: string): boolean => {
    const list = listRef.current
    const index = itemIdsRef.current.indexOf(id)
    if (list === null || index < 0) return false
    onJumpAway()
    list.scrollToIndex(index + 1, { align: 'start' })
    return true
  }

  const rail: ChatRailApi = { visibleIds, jumpToId }

  return { rail, noteVisible }
}

const itemIdOf = (child: ReactNode): string | null =>
  isValidElement<{ id?: unknown }>(child) && typeof child.props.id === 'string'
    ? child.props.id
    : null
