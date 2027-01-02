import {
  resultOf,
  runPageAction,
  tabsMessageOf,
  type BrowserActionInput,
  type BrowserBatchStepResult,
  type BrowserCall,
} from '@dltech/atlas-browser-engine'
import type { BrowserFile } from '@dltech/atlas-protocol/mac-link'

import type { BrowserConnection } from './connection'
import { linuxKeysOf } from './keys'
import type { SandboxTab, SandboxTabs } from './tabs'

export type SandboxCall = BrowserCall & { controller: AbortController; popups: string[] }

export type TabScope = {
  connection: BrowserConnection | undefined
  tabs: SandboxTabs
  sessionId: string
}

export const CANCELLED = 'The browser action was cancelled'

const RESTARTED =
  'The sandbox browser restarted, so that tab is gone. Use open with a url to open a new one.'
const NO_PAGE_URL = new Set(['close', 'console', 'network', 'dialog'])

export const failureOf = (message: string): BrowserBatchStepResult => ({ ok: false, message })

export const hostOf = (url: string): string => {
  const parsed = URL.parse(url)
  if (parsed === null) return ''
  return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.hostname : ''
}

export const tabListOf = ({ connection, tabs, sessionId }: TabScope): BrowserBatchStepResult => {
  const open =
    connection === undefined
      ? []
      : tabs.of(sessionId).flatMap(({ id, targetId }) => {
          if (!connection.has(targetId)) return []
          const host = hostOf(connection.page(targetId).url())
          return [{ id, tabId: id, host, presented: false }]
        })
  if (open.length === 0) return { ok: true, message: '' }
  return tabsMessageOf({ tabs: open })
}

export type FoundTab =
  | { connection: BrowserConnection; tab: SandboxTab; failure?: undefined }
  | { failure: BrowserBatchStepResult }

export const findTab = async (scope: TabScope & { tabId: string }): Promise<FoundTab> => {
  const { connection, tabs, sessionId, tabId } = scope
  const tab = tabs.find({ sessionId, id: tabId })
  if (connection !== undefined && tab !== undefined && connection.has(tab.targetId)) {
    return { connection, tab }
  }
  const restarted = connection === undefined ? await tabs.wasOpen(tabId) : tabs.lost(tabId)
  if (restarted) return { failure: failureOf(RESTARTED) }
  const list = tabListOf(scope).message
  return {
    failure: failureOf(
      `That browser tab is not open. ${list === '' ? 'No sandbox tab is open.' : list}`,
    ),
  }
}

export const runOnTab = async (args: {
  scope: TabScope
  input: BrowserActionInput
  call: SandboxCall
  files?: readonly BrowserFile[] | undefined
  budgetMs?: number | undefined
}): Promise<BrowserBatchStepResult> => {
  const { scope, input, call, files, budgetMs } = args
  const found = await findTab({ ...scope, tabId: String(input.tabId) })
  if (found.failure !== undefined) return found.failure
  const { connection, tab } = found
  const page = connection.page(tab.targetId)
  const address = hostOf(page.url())
  if (!NO_PAGE_URL.has(input.action) && address === '') {
    return failureOf('Atlas only controls http and https pages')
  }
  await page.ready()
  await connection.activate(tab.targetId)
  if (call.signal.aborted) return failureOf(call.reason ?? CANCELLED)
  const outcome = await runPageAction({
    page,
    input: linuxKeysOf(input),
    signal: call.signal,
    animate: false,
    files,
    budgetMs,
    closeTab: async () => {
      scope.tabs.remove(tab.targetId)
      await connection.closeTab(tab.targetId)
    },
  })
  return resultOf(call, outcome, { tabId: tab.id, host: hostOf(page.url()) || address })
}
