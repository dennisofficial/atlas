'use client'

import { createContext, useContext, type ReactNode, type RefObject } from 'react'

import type { ChatHandle } from '@dltech/atlas-ui/ai/chat'

import type { RevealSentence } from '../speech/follow-reveal'

const ChatHandleContext = createContext<RefObject<ChatHandle | null> | null>(null)

export function ChatHandleProvider({
  value,
  children,
}: {
  value: RefObject<ChatHandle | null>
  children: ReactNode
}) {
  return <ChatHandleContext.Provider value={value}>{children}</ChatHandleContext.Provider>
}

export const useChatHandle = (): RefObject<ChatHandle | null> | null =>
  useContext(ChatHandleContext)

export const sentenceSelectorOf = (key: string): string => `[data-speech-key="${CSS.escape(key)}"]`

export const chatItemIdOf = (element: Element): string | null =>
  element.closest('[data-chat-item-id]')?.getAttribute('data-chat-item-id') ?? null

export function revealSentenceOf(handle: RefObject<ChatHandle | null> | null): RevealSentence {
  return ({ element, key }) => {
    const itemId = chatItemIdOf(element)
    const centered =
      itemId !== null &&
      handle?.current?.centerWithinItem({ itemId, selector: sentenceSelectorOf(key) }) === true
    if (centered) return
    element.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }
}
