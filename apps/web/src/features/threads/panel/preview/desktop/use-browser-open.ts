'use client'

import { useEffect } from 'react'

import { updatePreviewBrowser } from '@/features/threads/data/preview-browser/use-preview-browser'

import { browserOpenIn, OFF_SCREEN_PROBLEM, openIsStale, opensInSession } from './browser-open'
import { answerBrowserOpen, watchBrowserOpens } from './pane-bridge'

export const NO_OPENED_TAB = 'Atlas could not open a tab in this session.'

export function useBrowserOpenRequest(args: { sessionId: string; openTab: () => void }): void {
  const { sessionId, openTab } = args
  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    return watchBrowserOpens({
      host: window,
      onOpen: (request) => {
        if (openIsStale({ request, now: Date.now() })) return
        if (!opensInSession({ request, sessionId })) return
        if (document.visibilityState === 'hidden') {
          void answerBrowserOpen({
            host: window,
            answer: { requestId: request.requestId, problem: OFF_SCREEN_PROBLEM },
          })
          return
        }
        let tabId: string | undefined
        updatePreviewBrowser({
          threadId: sessionId,
          change: ({ state }) => {
            const opened = browserOpenIn({ state, url: request.url })
            tabId = opened.tabId
            return opened.state
          },
        })
        openTab()
        void answerBrowserOpen({
          host: window,
          answer:
            tabId === undefined
              ? { requestId: request.requestId, problem: NO_OPENED_TAB }
              : { requestId: request.requestId, tabId },
        })
      },
    })
  }, [sessionId, openTab])
}
