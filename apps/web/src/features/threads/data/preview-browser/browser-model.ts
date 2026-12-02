import type { BrowserTabState } from '@dltech/atlas-protocol'
import { MAX_BROWSER_HISTORY } from '@dltech/atlas-protocol'
import { EViewportKind, type Viewport } from '@dltech/atlas-ui/ai/preview-browser'

import { parseWebUrl } from './web-url'

export { EViewportKind, type Viewport }

export const NEW_TAB_URL = 'atlas://new-tab'

export const MAX_HISTORY = MAX_BROWSER_HISTORY

export type FrameLoad = { url: string; seq: number }

export type BrowserTab = Omit<BrowserTabState, 'load' | 'sleptAt' | 'title' | 'viewport'> & {
  load: FrameLoad
  sleptAt: number | undefined
  viewport: Viewport
  title: string | undefined
}

export type BrowserState = {
  tabs: BrowserTab[]
  activeId: string | undefined
  nextId: number
}

const FULL_VIEWPORT: Viewport = { kind: EViewportKind.Full }

const tabOf = (args: { id: number; url: string }): BrowserTab => ({
  id: `tab-${args.id}`,
  history: [args.url],
  index: 0,
  load: { url: args.url, seq: 0 },
  sleptAt: undefined,
  viewport: FULL_VIEWPORT,
  title: undefined,
})

export const freshBrowser = (): BrowserState =>
  openTab({ state: { tabs: [], activeId: undefined, nextId: 1 } })

export function currentUrlOf(tab: BrowserTab): string {
  return tab.history[tab.index] ?? NEW_TAB_URL
}

export const canGoBack = (tab: BrowserTab): boolean => tab.index > 0

export const canGoForward = (tab: BrowserTab): boolean => tab.index < tab.history.length - 1

export function activeTabOf(state: BrowserState): BrowserTab | undefined {
  return state.tabs.find((tab) => tab.id === state.activeId)
}

const nextFreeId = (args: { tabs: BrowserTab[]; nextId: number }): number => {
  let nextId = args.nextId
  while (args.tabs.some((tab) => tab.id === `tab-${nextId}`)) nextId += 1
  return nextId
}

const inserted = (args: { state: BrowserState; tab: BrowserTab }): BrowserState => {
  const { state, tab } = args
  const at = state.tabs.findIndex((candidate) => candidate.id === state.activeId)
  const tabs = [...state.tabs]
  tabs.splice(at < 0 ? tabs.length : at + 1, 0, tab)
  return { tabs, activeId: tab.id, nextId: nextFreeId({ tabs, nextId: state.nextId }) }
}

export function openTab(args: { state: BrowserState; url?: string; id?: string }): BrowserState {
  const { state, url = NEW_TAB_URL, id } = args
  if (id !== undefined && state.tabs.some((tab) => tab.id === id)) return activateTab({ state, id })
  const fresh = tabOf({ id: state.nextId, url })
  const tab = id === undefined ? fresh : { ...fresh, id }
  return inserted({ state, tab })
}

export function closeTab(args: { state: BrowserState; id: string }): BrowserState {
  const { state, id } = args
  const at = state.tabs.findIndex((tab) => tab.id === id)
  if (at < 0) return state
  const tabs = state.tabs.filter((tab) => tab.id !== id)
  if (state.activeId !== id) return { ...state, tabs }
  return { ...state, tabs, activeId: (tabs[at] ?? tabs[at - 1])?.id }
}

export function activateTab(args: { state: BrowserState; id: string }): BrowserState {
  const { state, id } = args
  if (state.activeId === id || !state.tabs.some((tab) => tab.id === id)) return state
  return { ...state, activeId: id }
}

export function updateTab(args: {
  state: BrowserState
  id: string
  change: (tab: BrowserTab) => BrowserTab
}): BrowserState {
  const { state, id, change } = args
  const at = state.tabs.findIndex((tab) => tab.id === id)
  const current = state.tabs[at]
  if (current === undefined) return state
  const next = change(current)
  if (next === current) return state
  const tabs = [...state.tabs]
  tabs[at] = next
  return { ...state, tabs }
}

const comparableOf = (url: string): string | null => {
  const parsed = parseWebUrl(url)
  if (parsed === null) return null
  return `${parsed.origin}${parsed.pathname}${parsed.search}${parsed.hash}`
}

const sameUrl = (left: string, right: string): boolean => {
  if (left === right) return true
  const comparable = comparableOf(left)
  return comparable !== null && comparable === comparableOf(right)
}

const pushed = (args: { tab: BrowserTab; url: string }): BrowserTab => {
  const { tab, url } = args
  const history = [...tab.history.slice(0, tab.index + 1), url].slice(-MAX_HISTORY)
  return { ...tab, history, index: history.length - 1 }
}

const reloadedTo = (args: { tab: BrowserTab; index: number }): BrowserTab => {
  const { tab, index } = args
  const url = tab.history[index] ?? NEW_TAB_URL
  const title = index === tab.index ? tab.title : undefined
  return { ...tab, index, title, load: { url, seq: tab.load.seq + 1 } }
}

export function navigated(args: { tab: BrowserTab; url: string }): BrowserTab {
  const { tab, url } = args
  if (currentUrlOf(tab) === url) return tab
  const next = pushed({ tab, url })
  return { ...next, title: undefined, load: { url, seq: tab.load.seq + 1 } }
}

export function reconciled(args: { tab: BrowserTab; url: string }): BrowserTab {
  const { tab, url } = args
  if (sameUrl(currentUrlOf(tab), url)) return tab
  const previous = tab.history[tab.index - 1]
  if (previous !== undefined && sameUrl(previous, url)) return { ...tab, index: tab.index - 1 }
  const following = tab.history[tab.index + 1]
  if (following !== undefined && sameUrl(following, url)) return { ...tab, index: tab.index + 1 }
  return pushed({ tab, url })
}

export const reloaded = (tab: BrowserTab): BrowserTab => reloadedTo({ tab, index: tab.index })

export const steppedBack = (tab: BrowserTab): BrowserTab =>
  canGoBack(tab) ? reloadedTo({ tab, index: tab.index - 1 }) : tab

export const steppedForward = (tab: BrowserTab): BrowserTab =>
  canGoForward(tab) ? reloadedTo({ tab, index: tab.index + 1 }) : tab

export function titled(args: { tab: BrowserTab; title: string }): BrowserTab {
  const { tab } = args
  const title = args.title.trim() === '' ? undefined : args.title.trim()
  return tab.title === title ? tab : { ...tab, title }
}

export const withViewport = (args: { tab: BrowserTab; viewport: Viewport }): BrowserTab => {
  const { tab, viewport } = args
  const held = tab.viewport
  const unchanged =
    held.kind === viewport.kind &&
    (viewport.kind === EViewportKind.Full ||
      (held.kind === EViewportKind.Fixed &&
        held.width === viewport.width &&
        held.height === viewport.height))
  return unchanged ? tab : { ...tab, viewport }
}

const HALF_HISTORY = Math.floor((MAX_HISTORY - 1) / 2)

const boundedHistory = (args: {
  entries: string[]
  index: number
}): { entries: string[]; index: number } => {
  const { entries } = args
  const index = Math.min(Math.max(args.index, 0), entries.length - 1)
  if (entries.length <= MAX_HISTORY) return { entries, index }
  const start = Math.min(Math.max(index - HALF_HISTORY, 0), entries.length - MAX_HISTORY)
  return { entries: entries.slice(start, start + MAX_HISTORY), index: index - start }
}

export function withNativeHistory(args: {
  tab: BrowserTab
  history: { entries: string[]; index: number }
  title?: string
}): BrowserTab {
  const { tab, title } = args
  if (args.history.entries.length === 0) return tab
  const { entries: history, index } = boundedHistory(args.history)
  const retitled = title === undefined ? tab : titled({ tab, title })
  const unchanged =
    index === retitled.index &&
    history.length === retitled.history.length &&
    history.every((url, at) => url === retitled.history[at])
  return unchanged ? retitled : { ...retitled, history, index }
}

export const openPageCount = (state: BrowserState): number =>
  state.tabs.filter((tab) => currentUrlOf(tab) !== NEW_TAB_URL).length
