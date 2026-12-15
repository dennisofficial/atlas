'use client'

import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'

import { activeSpeechKey, isSpeechKeyDone } from '@dltech/atlas-core'

import {
  REVEAL_MARGIN_PX,
  shouldRevealSentence,
  type Rect,
  type RevealSentence,
} from './follow-reveal'
import type { SpeechPlayerScope } from './use-speech-player'

const USER_SCROLL_QUIET_MS = 4000

const SCROLL_KEYS = new Set(['PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'Home', 'End'])

const isTextField = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target.isContentEditable
  )
}

export function useSpeechHighlight(args: {
  root: RefObject<HTMLElement | null>
  scope: SpeechPlayerScope | null
  reveal?: RevealSentence | undefined
}): void {
  const { root, scope, reveal } = args
  const lastUserScroll = useRef(0)
  const activeKey = scope === null ? null : activeSpeechKey(scope.state)
  const open = scope !== null && scope.state.messageId !== null

  useEffect(() => {
    const element = root.current
    if (element === null) return undefined
    if (!open || scope === null) {
      element.removeAttribute('data-speech-open')
      for (const keyed of element.querySelectorAll('[data-speech-key]')) {
        keyed.removeAttribute('data-speech-state')
      }
      return undefined
    }
    element.setAttribute('data-speech-open', '')
    for (const keyed of element.querySelectorAll('[data-speech-key]')) {
      const key = keyed.getAttribute('data-speech-key') ?? ''
      const state = key === activeKey ? 'active' : isSpeechKeyDone(scope.state, key) ? 'done' : null
      if (state === null) keyed.removeAttribute('data-speech-state')
      else keyed.setAttribute('data-speech-state', state)
    }
    return undefined
  }, [open, scope, activeKey, root])

  useEffect(() => {
    const element = root.current
    if (element === null || scope === null || !open) return undefined
    const handleClick = (event: MouseEvent) => {
      if (!(event.target instanceof HTMLElement)) return
      const keyed = event.target.closest('[data-speech-key]')
      if (keyed === null) return
      const key = keyed.getAttribute('data-speech-key')
      const index = scope.state.segments.findIndex((segment) => segment.key === key)
      if (index < 0) return
      scope.seek(index)
    }
    element.addEventListener('click', handleClick)
    return () => element.removeEventListener('click', handleClick)
  }, [open, scope, root])

  useEffect(() => {
    const markUserScroll = () => {
      lastUserScroll.current = Date.now()
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (SCROLL_KEYS.has(event.key)) markUserScroll()
    }
    window.addEventListener('wheel', markUserScroll, { passive: true })
    window.addEventListener('touchmove', markUserScroll, { passive: true })
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('wheel', markUserScroll)
      window.removeEventListener('touchmove', markUserScroll)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [])

  useEffect(() => {
    if (!open || scope === null || activeKey === null) return
    if (Date.now() - lastUserScroll.current < USER_SCROLL_QUIET_MS) return
    const element = root.current?.querySelector(`[data-speech-key="${CSS.escape(activeKey)}"]`)
    if (element == null) return
    const viewport = element.closest('[data-slot="chat-viewport"]')
    const viewportRect: Rect = viewport?.getBoundingClientRect() ?? {
      top: 0,
      bottom: window.innerHeight,
    }
    const hidden = shouldRevealSentence({
      target: element.getBoundingClientRect(),
      viewport: viewportRect,
      margin: REVEAL_MARGIN_PX,
    })
    if (!hidden) return
    if (reveal !== undefined) reveal({ element, key: activeKey })
    else element.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [open, activeKey, root, reveal])
}

export { isTextField }
