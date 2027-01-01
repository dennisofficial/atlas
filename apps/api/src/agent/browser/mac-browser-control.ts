import {
  browserActivitySchema,
  browserResultSchema,
  type BrowserResult,
  type JsonRpcMessage,
} from '@dltech/atlas-protocol/mac-link'

import { MacOfflineError, type MacChannel, type MacLink } from '../mac-link/port'
import type { BrowserActor, BrowserControl, BrowserRunArgs } from './browser-port'

export const BROWSER_SERVER_NAME = 'atlas-browser'

export const BROWSER_METHOD = 'browser'

export const BROWSER_STARTED_METHOD = 'browser.started'

export const BROWSER_OPEN_WAIT_MS = 0

export const BROWSER_RECONNECT_WAIT_MS = 15_000

export const BROWSER_ACTION_TIMEOUT_MS = 60_000

export const BROWSER_OFFLINE_MESSAGE =
  'the Atlas Mac app is not connected, so the Browser pane is unavailable. If the app is open, it may be reconnecting after sleep or a network change: try once more. If that fails too, ask the operator to open the Mac app, or to quit it with Cmd+Q and open it again if it is already open.'

export const BROWSER_UNAVAILABLE_MESSAGE =
  'the Atlas Mac app could not open the Browser pane. It may run an older Atlas build, or the pane may be closed.'

export const BROWSER_INTERRUPTED_MESSAGE =
  'the browser action was interrupted before it finished, so it is unknown whether it happened'

export const BROWSER_TIMEOUT_MESSAGE =
  'the Browser pane did not answer the action in time, so it is unknown whether it happened'

export const BROWSER_CLOSED_MESSAGE =
  'the Browser pane closed, lost the tab or disconnected before the action finished, so it is unknown whether the action happened'

export const BROWSER_UNREADABLE_MESSAGE =
  'the Atlas Mac app sent a browser reply that this build cannot read'

const failure = (message: string): BrowserResult => ({ ok: false, message })

const exchange = (args: {
  channel: MacChannel
  request: {
    sessionId: string
    callId: string
    input: BrowserRunArgs['input']
    files?: BrowserRunArgs['files']
    signIns?: BrowserRunArgs['signIns']
  }
  timeoutMs: number
  signal: AbortSignal
  onStarted: BrowserRunArgs['onStarted']
}): Promise<BrowserResult> =>
  new Promise((resolve) => {
    let settled = false
    let started = false
    let timer: ReturnType<typeof setTimeout> | undefined

    const finish = (result: BrowserResult): void => {
      if (settled) return
      settled = true
      if (timer !== undefined) clearTimeout(timer)
      args.signal.removeEventListener('abort', onAbort)
      args.channel.close()
      resolve(result)
    }

    const onAbort = (): void => finish(failure(BROWSER_INTERRUPTED_MESSAGE))

    const onMessage = (message: JsonRpcMessage): void => {
      if (settled) return
      if (message.method === BROWSER_STARTED_METHOD) {
        const activity = browserActivitySchema.safeParse(message.params)
        if (started || !activity.success) return
        const wanted = args.request.input.tabId
        if (wanted !== undefined && activity.data.tabId !== wanted) return
        started = true
        args.onStarted(activity.data)
        return
      }
      if (message.id !== args.request.callId) return
      const reply = browserResultSchema.safeParse(message.result)
      finish(reply.success ? reply.data : failure(BROWSER_UNREADABLE_MESSAGE))
    }

    if (args.signal.aborted) {
      finish(failure(BROWSER_INTERRUPTED_MESSAGE))
      return
    }

    timer = setTimeout(() => finish(failure(BROWSER_TIMEOUT_MESSAGE)), args.timeoutMs)
    args.signal.addEventListener('abort', onAbort, { once: true })
    args.channel.onMessage(onMessage)
    args.channel.onClosed(() => finish(failure(BROWSER_CLOSED_MESSAGE)))
    args.channel.send({
      jsonrpc: '2.0',
      id: args.request.callId,
      method: BROWSER_METHOD,
      params: args.request,
    })
  })

const openFailed = (error: unknown): string =>
  error instanceof MacOfflineError ? BROWSER_OFFLINE_MESSAGE : BROWSER_UNAVAILABLE_MESSAGE

export const macBrowserControlOf = (args: {
  macLink: MacLink
  timeoutMs?: number | undefined
}): BrowserControl => {
  const timeoutMs = args.timeoutMs ?? BROWSER_ACTION_TIMEOUT_MS

  const actorOf = (target: { sessionId: string; userId: string }): BrowserActor => ({
    async run(run) {
      if (run.signal.aborted) return failure(BROWSER_INTERRUPTED_MESSAGE)

      const online = await args.macLink.online(target.userId, {
        waitMs: BROWSER_RECONNECT_WAIT_MS,
        signal: run.signal,
      })
      if (run.signal.aborted) return failure(BROWSER_INTERRUPTED_MESSAGE)
      if (!online) return failure(BROWSER_OFFLINE_MESSAGE)

      let channel: MacChannel
      try {
        channel = await args.macLink.open({
          userId: target.userId,
          server: {
            name: BROWSER_SERVER_NAME,
            transport: { kind: 'browser', sessionId: target.sessionId },
          },
          waitMs: BROWSER_OPEN_WAIT_MS,
        })
      } catch (error) {
        return failure(openFailed(error))
      }

      return await exchange({
        channel,
        request: {
          sessionId: target.sessionId,
          callId: run.callId,
          input: run.input,
          ...(run.files === undefined ? {} : { files: run.files }),
          ...(run.signIns === undefined ? {} : { signIns: run.signIns }),
        },
        timeoutMs,
        signal: run.signal,
        onStarted: run.onStarted,
      })
    },
  })

  return { of: actorOf }
}
