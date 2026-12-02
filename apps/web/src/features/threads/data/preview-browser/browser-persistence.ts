import {
  browserWorkspaceStateSchema,
  type BrowserWorkspaceState,
  type BrowserTabState,
} from '@dltech/atlas-protocol'
import { EViewportKind, type Viewport } from '@dltech/atlas-ui/ai/preview-browser'

import { NEW_TAB_URL, freshBrowser, type BrowserState, type BrowserTab } from './browser-model'

export const BROWSER_STORAGE_PREFIX = 'atlas.preview-browser.v1.'

export const storageKeyOf = (sessionId: string): string => `${BROWSER_STORAGE_PREFIX}${sessionId}`

export const dirtyKeyOf = (sessionId: string): string =>
  `${BROWSER_STORAGE_PREFIX}dirty.${sessionId}`

const viewportOf = (viewport: BrowserTabState['viewport']): Viewport =>
  viewport.kind === 'full'
    ? { kind: EViewportKind.Full }
    : { kind: EViewportKind.Fixed, width: viewport.width, height: viewport.height }

const restoredTab = (tab: BrowserTabState): BrowserTab => ({
  id: tab.id,
  history: tab.history,
  index: tab.index,
  load: { url: tab.history[tab.index] ?? NEW_TAB_URL, seq: tab.load?.seq ?? 0 },
  sleptAt: undefined,
  viewport: viewportOf(tab.viewport),
  title: tab.title,
})

export function fromWorkspaceState(state: BrowserWorkspaceState): BrowserState {
  const { tabs, activeId, nextId } = state
  return { tabs: tabs.map(restoredTab), activeId, nextId }
}

export const toWorkspaceState = (state: BrowserState): BrowserWorkspaceState =>
  browserWorkspaceStateSchema.parse(JSON.parse(serializeBrowserState(state)))

export function parseBrowserState(raw: string | null): BrowserState {
  if (raw === null) return freshBrowser()
  try {
    const parsed = browserWorkspaceStateSchema.safeParse(JSON.parse(raw))
    if (!parsed.success) return freshBrowser()
    return fromWorkspaceState(parsed.data)
  } catch {
    return freshBrowser()
  }
}

export const serializeBrowserState = (state: BrowserState): string => JSON.stringify(state)
