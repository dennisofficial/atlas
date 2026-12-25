import type { PreviewBrowserTab, PreviewPort } from '@dltech/atlas-ui/ai/preview-browser'

import {
  currentUrlOf,
  type BrowserTab as HeldBrowserTab,
} from '@/features/threads/data/preview-browser/browser-model'
import { pageTitleOf, titleOf } from '@/features/threads/data/preview-browser/tab-title'
import { previewPortForUrl } from '@/features/threads/data/preview-ports'
import { faviconOf } from '@/features/threads/panel/preview/desktop/favicon-cache'
import type { PaneStateRecord } from '@/features/threads/panel/preview/desktop/pane-state'

import type { BrowserLink } from './profile-types'

export function tabTitleOf(args: {
  tab: HeldBrowserTab
  native: Pick<PaneStateRecord, 'url' | 'title'> | undefined
  visits: readonly BrowserLink[]
}): string {
  const { tab, native, visits } = args
  const url = currentUrlOf(tab)
  const live = native?.url === url ? native.title : undefined
  const visited = () =>
    visits.find((visit) => visit.url === url && pageTitleOf(visit) !== undefined)?.title
  const title =
    pageTitleOf({ url, title: tab.title }) ?? pageTitleOf({ url, title: live }) ?? visited()
  return titleOf({ url, title })
}

export function chromeTabOf(args: {
  tab: HeldBrowserTab
  ports: PreviewPort[]
  loading: boolean
  native: PaneStateRecord | undefined
  visits: readonly BrowserLink[]
}): PreviewBrowserTab {
  const { tab, ports, loading, native } = args
  const url = currentUrlOf(tab)
  return {
    id: tab.id,
    title: tabTitleOf(args),
    url,
    favicon: faviconOf({ url, native }),
    status: previewPortForUrl({ url, ports })?.status,
    loading,
  }
}
