'use client'

import { useEffect } from 'react'

import { updatePreviewBrowser } from '../../../data/preview-browser/use-preview-browser'
import { reportedLocation, reportedTitle } from '../report-navigation'
import { rememberFavicon } from './favicon-cache'
import { watchPaneEvents, watchPaneNavigations, watchPaneTitles } from './pane-bridge'
import { notePaneLocation } from './pane-locations'
import { appliedPaneState, adoptedPaneTab, closedPaneTab } from './pane-model-sync'
import { clearPaneOverlay } from './pane-overlay'
import { applyPaneState, paneStateOf, removePaneState } from './pane-state'
import { paneTargetOf } from './pane-target'

export function PaneReports() {
  useEffect(() => {
    const stopNavigations = watchPaneNavigations({
      host: window,
      onReport: (report) => {
        const target = paneTargetOf(report.id)
        if (target === null) return
        notePaneLocation({ id: report.id, url: report.url })
        updatePreviewBrowser({
          threadId: target.threadId,
          observed: true,
          change: ({ state }) => reportedLocation({ state, tabId: target.tabId, url: report.url }),
        })
      },
    })
    const stopTitles = watchPaneTitles({
      host: window,
      onReport: (report) => {
        const target = paneTargetOf(report.id)
        if (target === null) return
        updatePreviewBrowser({
          threadId: target.threadId,
          observed: true,
          change: ({ state }) => reportedTitle({ state, tabId: target.tabId, title: report.title }),
        })
      },
    })
    const stopEvents = watchPaneEvents({
      host: window,
      onEvent: (event) => {
        if (event.kind === 'state') {
          const previousUrl = paneStateOf(event.id)?.url
          rememberFavicon(event)
          applyPaneState(event)
          notePaneLocation({ id: event.id, url: event.url })
          const target = paneTargetOf(event.id)
          if (target === null) return
          updatePreviewBrowser({
            threadId: target.threadId,
            observed: true,
            change: ({ state }) =>
              appliedPaneState({ state, tabId: target.tabId, event, previousUrl }),
          })
          return
        }
        if (event.kind === 'popup') {
          const opener = paneTargetOf(event.openerId)
          const opened = paneTargetOf(event.id)
          if (opener === null || opened === null) return
          updatePreviewBrowser({
            threadId: opener.threadId,
            change: ({ state }) => adoptedPaneTab({ state, id: opened.tabId, url: event.url }),
          })
          return
        }
        if (event.kind === 'opened') {
          const opened = paneTargetOf(event.id)
          if (opened === null) return
          notePaneLocation({ id: event.id, url: event.url })
          updatePreviewBrowser({
            threadId: opened.threadId,
            change: ({ state }) => adoptedPaneTab({ state, id: opened.tabId, url: event.url }),
          })
          return
        }
        if (event.kind === 'find-result') return
        removePaneState(event.id)
        void clearPaneOverlay(event.id)
        if (event.kind !== 'closed') return
        const target = paneTargetOf(event.id)
        if (target === null) return
        updatePreviewBrowser({
          threadId: target.threadId,
          change: ({ state }) => closedPaneTab({ state, tabId: target.tabId }),
        })
      },
    })
    return () => {
      stopNavigations()
      stopTitles()
      stopEvents()
    }
  }, [])
  return null
}
