import type { BrowserState } from '@/features/threads/data/preview-browser/browser-model'
import { openUrlIn } from '@/features/threads/data/preview-browser/open-in-browser'

export type BrowserOpenRequest = {
  requestId: string
  sessionId: string
  url: string
  sentAt?: number
}

export function browserOpenIn(args: { state: BrowserState; url: string }): {
  state: BrowserState
  tabId: string | undefined
} {
  const state = openUrlIn({ state: args.state, url: args.url })
  return { state, tabId: state.activeId }
}

export const opensInSession = (args: { request: BrowserOpenRequest; sessionId: string }): boolean =>
  args.request.sessionId === args.sessionId

export const OFF_SCREEN_PROBLEM = 'not-on-screen'

export const OPEN_STALE_MS = 2500

export const openIsStale = (args: { request: BrowserOpenRequest; now: number }): boolean =>
  typeof args.request.sentAt === 'number' && args.now - args.request.sentAt > OPEN_STALE_MS

export const answersOffScreen = (args: {
  request: BrowserOpenRequest
  sessionId: string | undefined
}): boolean => !opensInSession({ request: args.request, sessionId: args.sessionId ?? '' })
