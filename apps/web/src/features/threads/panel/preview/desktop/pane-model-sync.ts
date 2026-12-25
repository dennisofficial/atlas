import {
  closeTab,
  openTab,
  updateTab,
  withNativeHistory,
  type BrowserState,
} from '../../../data/preview-browser/browser-model'
import { pageTitleOf } from '../../../data/preview-browser/tab-title'
import type { PaneEventState } from './pane-events'

export function appliedPaneState(args: {
  state: BrowserState
  tabId: string
  event: PaneEventState
  previousUrl?: string | undefined
}): BrowserState {
  const { state, tabId, event, previousUrl } = args
  const reported = pageTitleOf(event)
  const leftPage = Boolean(previousUrl) && previousUrl !== event.url
  return updateTab({
    state,
    id: tabId,
    change: (held) => {
      const title = reported ?? (leftPage ? undefined : held.title)
      const tab = title === held.title ? held : { ...held, title }
      return withNativeHistory({ tab, history: event.history })
    },
  })
}

export function adoptedPaneTab(args: {
  state: BrowserState
  id: string
  url: string
}): BrowserState {
  const { state, id, url } = args
  if (state.tabs.some((tab) => tab.id === id)) return state
  return openTab({ state, url, id })
}

export const closedPaneTab = (args: { state: BrowserState; tabId: string }): BrowserState =>
  closeTab({ state: args.state, id: args.tabId })
