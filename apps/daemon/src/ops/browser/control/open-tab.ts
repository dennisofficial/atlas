import {
  attachPage,
  resultOf,
  runPageAction,
  type BrowserBatchStepResult,
} from '@dltech/atlas-browser-engine'

import type { BrowserConnection } from './connection'
import { CANCELLED, failureOf, hostOf, type SandboxCall } from './run-action'
import type { SandboxTabs } from './tabs'

const NAVIGATE_CAP_MS = 30_000

const within = <T>(args: {
  promise: Promise<T>
  signal: AbortSignal
  ms: number
}): Promise<T | undefined> =>
  new Promise((resolve, reject) => {
    const finish = (): void => {
      clearTimeout(timer)
      args.signal.removeEventListener('abort', give)
    }
    const give = (): void => {
      finish()
      resolve(undefined)
    }
    const timer = setTimeout(give, args.ms)
    args.signal.addEventListener('abort', give, { once: true })
    args.promise.then(
      (value) => {
        finish()
        resolve(value)
      },
      (error: unknown) => {
        finish()
        reject(error)
      },
    )
  })

const closeStrays = async (args: {
  connection: BrowserConnection
  tabs: SandboxTabs
}): Promise<void> => {
  for (const targetId of args.connection.targetIds()) {
    if (args.tabs.byTarget(targetId) === undefined) await args.connection.closeTab(targetId)
  }
}

export const openTab = async (args: {
  connection: BrowserConnection
  fresh: boolean
  tabs: SandboxTabs
  sessionId: string
  url: string
  call: SandboxCall
}): Promise<BrowserBatchStepResult> => {
  const { connection, tabs, sessionId, url, call } = args
  const targetId = await connection.createTab()
  const tabId = tabs.add({ sessionId, targetId })
  const dropTab = async (): Promise<void> => {
    tabs.remove(targetId)
    await connection.closeTab(targetId)
  }
  const abandoned = async (): Promise<BrowserBatchStepResult> => {
    await dropTab()
    return failureOf(call.reason ?? CANCELLED)
  }
  if (args.fresh) await closeStrays({ connection, tabs })
  const page = connection.page(targetId)
  try {
    await page.ready()
    await attachPage({ page })
    await connection.activate(targetId)
  } catch (error) {
    await dropTab().catch(() => undefined)
    throw error
  }
  if (call.signal.aborted) return abandoned()
  const errorText = await within({
    promise: page.navigate(url),
    signal: call.signal,
    ms: NAVIGATE_CAP_MS,
  })
  const outcome = await runPageAction({
    page,
    input: { action: 'open', tabId, url },
    signal: call.signal,
    animate: false,
  })
  if (call.signal.aborted) return abandoned()
  const host = hostOf(page.url()) || hostOf(url)
  const result = resultOf(call, outcome, { tabId, host })
  if (errorText === undefined || !result.ok) return result
  return { ...result, message: `${result.message}\nThe page could not be loaded: ${errorText}` }
}
