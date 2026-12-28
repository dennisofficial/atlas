import type { ScrollBoxRenderable, TextRenderable } from '@opentui/core'
import { useRef, useState } from 'react'

import { mcpTaskLinkCardKeyOf, type McpTaskLinkCard } from '@dltech/atlas-client/session'

import { useProportionalThumb } from '../ui/scrollbar-thumb'

export type LinkNavigation = ReturnType<typeof useLinkNavigation>

export function useLinkNavigation(cards: readonly McpTaskLinkCard[]) {
  const [picked, setPicked] = useState<string | null>(null)
  const scroller = useRef<ScrollBoxRenderable>(null)
  const attach = useProportionalThumb(scroller)
  const active = Math.max(
    0,
    cards.findIndex((card) => mcpTaskLinkCardKeyOf(card) === picked),
  )

  const handleNext = () => {
    const box = scroller.current
    const current = cards[active]
    if (box === null || current === undefined) return
    const card = box.getRenderable(mcpTaskLinkCardKeyOf(current))
    const { viewport } = box
    if (card !== undefined) {
      const hidden = card.y + card.height - viewport.y - viewport.height
      if (hidden > 0 && card.y < viewport.y + viewport.height) {
        box.scrollBy(Math.min(hidden, Math.max(1, viewport.height - 1)))
        return
      }
    }
    const next = cards[(active + 1) % cards.length]
    if (next === undefined) return
    const key = mcpTaskLinkCardKeyOf(next)
    setPicked(key)
    const target = box.getRenderable(key)
    if (target !== undefined) box.scrollBy(target.y - viewport.y)
  }

  const canPress = (action: TextRenderable | null): boolean => {
    const box = scroller.current
    if (box === null || action === null) return false
    const { viewport } = box
    if (action.y >= viewport.y && action.y < viewport.y + viewport.height) return true
    const card = cards[active]
    if (card !== undefined) box.scrollChildIntoView(mcpTaskLinkCardKeyOf(card))
    return false
  }

  return { active, attach, handleNext, canPress }
}
