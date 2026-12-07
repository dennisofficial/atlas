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

import { centerWhenMounted } from './chat-internals/center-when-mounted'

export interface ChatRailApi {
  anchor: number
  offsetsOf: (ids: readonly string[]) => readonly (number | null)[]
  scrollSizeOf: () => number
  jumpToId: (id: string) => boolean
}

export interface ChatHandle {
  centerWithinItem: (args: { itemId: string; selector: string }) => boolean
}

export const RAIL_READ_SHARE = 1 / 2
export const RAIL_FOCUS_STEP = 0.02

const RAIL_ANCHOR_STEP_PX = 4

export function useChatRail(params: {
  listRef: RefObject<VListHandle | null>
  rootRef: RefObject<HTMLDivElement | null>
  content: readonly ReactNode[]
  active: boolean
  onJumpAway: () => void
}) {
  const { listRef, rootRef, content, active, onJumpAway } = params
  const [anchor, setAnchor] = useState(0)
  const anchorRef = useRef(0)
  const itemIdsRef = useRef<readonly (string | null)[]>([])
  const offsetsRef = useRef<readonly (number | null)[]>([])

  useLayoutEffect(() => {
    itemIdsRef.current = content.map(itemIdOf)
  })

  const offsetsOf = (ids: readonly string[]): readonly (number | null)[] => {
    const list = listRef.current
    const itemIds = itemIdsRef.current
    if (list === null) return ids.map(() => null)
    const offsets = ids.map((id) => {
      const index = itemIds.indexOf(id)
      return index < 0 ? null : list.getItemOffset(index + 1)
    })
    offsetsRef.current = offsets
    return offsets
  }

  const scrollSizeOf = (): number => listRef.current?.scrollSize ?? 0

  const noteReading = () => {
    const list = listRef.current
    if (list === null || !active) return
    const next = Math.round(list.scrollOffset + list.viewportSize * RAIL_READ_SHARE)
    if (Math.abs(next - anchorRef.current) < anchorStepOf(offsetsRef.current)) return
    anchorRef.current = next
    setAnchor(next)
  }

  const jumpToId = (id: string): boolean => {
    const list = listRef.current
    const index = itemIdsRef.current.indexOf(id)
    if (list === null || index < 0) return false
    onJumpAway()
    list.scrollToIndex(index + 1, { align: alignOf({ list, index: index + 1 }) })
    return true
  }

  const rail: ChatRailApi = { anchor, offsetsOf, scrollSizeOf, jumpToId }

  const centerWithinItem = (args: { itemId: string; selector: string }): boolean => {
    const index = itemIdsRef.current.indexOf(args.itemId)
    if (listRef.current === null || index < 0) return false
    onJumpAway()
    centerWhenMounted({
      find: () => {
        const root = rootRef.current
        const target = root?.querySelector(
          `[data-chat-item-id="${CSS.escape(args.itemId)}"] ${args.selector}`,
        )
        const viewport = root?.querySelector('[data-slot="chat-viewport"]')
        if (target == null || viewport == null) return null
        return { target, viewport }
      },
      reveal: () => listRef.current?.scrollToIndex(index + 1, { align: 'center' }),
      scrollBy: (delta) => listRef.current?.scrollBy(delta),
    })
    return true
  }

  return { rail, noteReading, centerWithinItem }
}

const anchorStepOf = (offsets: readonly (number | null)[]): number => {
  const placed = offsets.flatMap((offset) => (offset === null ? [] : [offset]))
  const gaps = placed.slice(1).map((offset, index) => Math.abs(offset - (placed[index] ?? offset)))
  if (gaps.length === 0) return RAIL_ANCHOR_STEP_PX
  return Math.max(RAIL_ANCHOR_STEP_PX, Math.round(Math.min(...gaps) * RAIL_FOCUS_STEP))
}

const alignOf = (args: { list: VListHandle; index: number }): 'center' | 'start' =>
  args.list.getItemSize(args.index) > args.list.viewportSize ? 'start' : 'center'

const itemIdOf = (child: ReactNode): string | null =>
  isValidElement<{ id?: unknown }>(child) && typeof child.props.id === 'string'
    ? child.props.id
    : null
