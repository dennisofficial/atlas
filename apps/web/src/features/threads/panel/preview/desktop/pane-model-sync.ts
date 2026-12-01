import {
  closeTab,
  openTab,
  updateTab,
  withNativeHistory,
  type BrowserState,
} from '../../../data/preview-browser/browser-model'
import type { PaneEventState } from './pane-events'

export function appliedPaneState(args: {
  state: BrowserState
  tabId: string
  event: PaneEventState
}): BrowserState {
  const { state, tabId, event } = args
  const tab = state.tabs.find((held) => held.id === tabId)
  if (tab === undefined) return state
  const title = event.title.trim() === '' ? undefined : event.title
  return updateTab({
    state,
    id: tabId,
    change: (held) => withNativeHistory({ tab: { ...held, title }, history: event.history }),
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
