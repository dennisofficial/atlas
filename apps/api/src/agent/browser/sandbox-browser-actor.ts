import { nextKey, type RemoteCalls } from '@dltech/atlas-host'
import {
  browserActedSchema,
  ECallStatus,
  EDaemonCapability,
  type BrowserActOp,
} from '@dltech/atlas-protocol'
import { EBrowserAction } from '@dltech/atlas-protocol/mac-link'

import type { BrowserRunArgs, BrowserRunResult, SandboxActor } from './browser-port'
import { BROWSER_ACTION_TIMEOUT_MS, BROWSER_INTERRUPTED_MESSAGE } from './mac-browser-control'

export const SANDBOX_TIMEOUT_MESSAGE =
  'the sandbox browser did not answer the action in time, so it is unknown whether it happened'

export const SANDBOX_UNFINISHED_MESSAGE =
  'the sandbox browser did not finish the action, so it is unknown whether it happened'

export const SANDBOX_UNREADABLE_MESSAGE =
  'the sandbox daemon sent a browser reply that this build cannot read'

export type SandboxLink = Pick<RemoteCalls, 'ready' | 'daemonCapabilities' | 'invoke' | 'ack'>

const failure = (message: string): BrowserRunResult => ({ ok: false, message })

const readyUnlessAborted = ({
  calls,
  signal,
}: {
  calls: SandboxLink
  signal: AbortSignal
}): Promise<boolean> =>
  new Promise((resolve) => {
    if (signal.aborted) {
      resolve(false)
      return
    }
    const finish = (ready: boolean): void => {
      signal.removeEventListener('abort', handleAbort)
      resolve(ready)
    }
    const handleAbort = (): void => finish(false)
    signal.addEventListener('abort', handleAbort, { once: true })
    calls.ready().then(
      () => finish(true),
      () => finish(false),
    )
  })

const opOf = ({ sessionId, run }: { sessionId: string; run: BrowserRunArgs }): BrowserActOp => ({
  op: 'browser.act',
  sessionId,
  input: run.input,
  ...(run.files === undefined ? {} : { files: [...run.files] }),
})

export const sandboxBrowserOf = ({
  calls,
  sessionId,
  timeoutMs = BROWSER_ACTION_TIMEOUT_MS,
}: {
  calls: SandboxLink
  sessionId: string
  timeoutMs?: number | undefined
}): SandboxActor => ({
  async isAvailable({ signal }) {
    const ready = await readyUnlessAborted({ calls, signal })
    return ready && calls.daemonCapabilities().includes(EDaemonCapability.BrowserAct)
  },

  async run(run) {
    if (run.signal.aborted) return failure(BROWSER_INTERRUPTED_MESSAGE)
    const deadline = new AbortController()
    const timer = setTimeout(() => deadline.abort(), timeoutMs)
    const key = nextKey()
    if (run.input.action !== EBrowserAction.Tabs) run.onSandboxStarted?.()
    try {
      const result = await calls.invoke({
        key,
        op: opOf({ sessionId, run }),
        signal: AbortSignal.any([run.signal, deadline.signal]),
        callerAcks: true,
      })
      void calls.ack({ key }).catch(() => undefined)
      if (result.status === ECallStatus.Failed) {
        if (run.signal.aborted) return failure(BROWSER_INTERRUPTED_MESSAGE)
        if (deadline.signal.aborted) return failure(SANDBOX_TIMEOUT_MESSAGE)
        return failure(`${SANDBOX_UNFINISHED_MESSAGE}: ${result.error.message}`)
      }
      const acted = browserActedSchema.safeParse(result.value)
      return acted.success ? acted.data : failure(SANDBOX_UNREADABLE_MESSAGE)
    } finally {
      clearTimeout(timer)
    }
  },
})
