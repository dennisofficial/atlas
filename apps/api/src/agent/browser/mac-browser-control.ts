import { BROWSER_ACTION_TIMEOUT_MS } from '@dltech/atlas-protocol'
import {
  browserActivitySchema,
  browserResultSchema,
  EBrowserAction,
  type BrowserResult,
  type JsonRpcMessage,
} from '@dltech/atlas-protocol/mac-link'

import {
  EMacRoute,
  MacOfflineError,
  type MacChannel,
  type MacLink,
  type MacRoute,
} from '../mac-link/port'
import type { BrowserActor, BrowserControl, BrowserRunArgs, BrowserRunResult } from './browser-port'

export const BROWSER_SERVER_NAME = 'atlas-browser'

export const BROWSER_METHOD = 'browser'

export const BROWSER_STARTED_METHOD = 'browser.started'

export const BROWSER_OPEN_WAIT_MS = 0

export const BROWSER_RECONNECT_WAIT_MS = 15_000

export const BROWSER_MIN_OPEN_WAIT_MS = 2_000

export { BROWSER_ACTION_TIMEOUT_MS }

export const BROWSER_ROUTE_ATTEMPTS = 3

export const BROWSER_OFFLINE_MESSAGE =
  'the Atlas Mac app is not connected, so the Browser pane is unavailable. If the app is open, it may be reconnecting after sleep or a network change: try once more. If that fails too, ask the operator to open the Mac app, or to quit it with Cmd+Q and open it again if it is already open.'

export const BROWSER_ELSEWHERE_MESSAGE =
  "the Atlas Mac app is not connected on the Mac that holds this session's browser tabs, although another of the operator's Macs is connected. Nothing ran there. Try once more, or ask the operator to open the Mac app on that Mac. To start fresh on the connected Mac instead, use open with a url: the earlier tabs stay on the other Mac, and sign-ins may differ."

export const BROWSER_UNROUTED_MESSAGE =
  "Atlas could not read or record which Mac holds this session's browser tabs, so nothing was sent to a Mac. Try once more."

export const BROWSER_UNSETTLED_MESSAGE =
  'the operator kept moving this session between Macs while the call was starting, so nothing was sent. Try once more.'

export const BROWSER_MOVED_NOTICE =
  "Note: this ran on a different Mac than this session's earlier browser calls, because that Mac is not connected. Sign-ins may differ here, and earlier tabIds do not apply. Later browser calls of this session stay on this Mac."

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

const startsFresh = (input: BrowserRunArgs['input']): boolean =>
  input.action === EBrowserAction.Open && input.url !== undefined

type Claimed = { channel: MacChannel; moved: boolean } | { refused: BrowserRunResult }

const refusal = (message: string): Claimed => ({
  refused: { ...failure(message), unreached: true },
})

const interrupted = (): Claimed => ({ refused: failure(BROWSER_INTERRUPTED_MESSAGE) })

const claimChannel = async ({
  macLink,
  target,
  run,
  now,
}: {
  macLink: MacLink
  target: { sessionId: string; userId: string }
  run: BrowserRunArgs
  now: () => number
}): Promise<Claimed> => {
  const { userId, sessionId } = target
  const reachBy = run.reachWithinMs === undefined ? undefined : now() + run.reachWithinMs
  const routeWaitMs = (): number =>
    reachBy === undefined ? BROWSER_RECONNECT_WAIT_MS : Math.max(reachBy - now(), 0)
  const openWaitMs = (): number =>
    reachBy === undefined
      ? BROWSER_OPEN_WAIT_MS
      : Math.max(reachBy - now(), BROWSER_MIN_OPEN_WAIT_MS)

  for (let attempt = 0; attempt < BROWSER_ROUTE_ATTEMPTS; attempt += 1) {
    let route: MacRoute
    try {
      route = await macLink.route({
        userId,
        sessionId,
        wait: { waitMs: routeWaitMs(), signal: run.signal },
        mayMove: startsFresh(run.input),
      })
    } catch {
      return refusal(BROWSER_UNROUTED_MESSAGE)
    }
    if (run.signal.aborted) return interrupted()
    if (route.kind === EMacRoute.Offline) return refusal(BROWSER_OFFLINE_MESSAGE)
    if (route.kind === EMacRoute.Elsewhere) return refusal(BROWSER_ELSEWHERE_MESSAGE)
    const { deviceId, moved, seen } = route

    let channel: MacChannel
    try {
      channel = await macLink.open({
        userId,
        deviceId,
        server: { name: BROWSER_SERVER_NAME, transport: { kind: 'browser', sessionId } },
        waitMs: openWaitMs(),
      })
    } catch (error) {
      return run.signal.aborted ? interrupted() : refusal(openFailed(error))
    }
    if (run.signal.aborted) {
      channel.close()
      return interrupted()
    }

    try {
      if (await macLink.bind({ userId, sessionId, deviceId, seen })) return { channel, moved }
    } catch {
      channel.close()
      return refusal(BROWSER_UNROUTED_MESSAGE)
    }
    channel.close()
  }
  return refusal(BROWSER_UNSETTLED_MESSAGE)
}

export const macBrowserControlOf = (args: {
  macLink: MacLink
  timeoutMs?: number | undefined
  now?: (() => number) | undefined
}): BrowserControl => {
  const timeoutMs = args.timeoutMs ?? BROWSER_ACTION_TIMEOUT_MS
  const now = args.now ?? (() => Date.now())

  const actorOf = (target: { sessionId: string; userId: string }): BrowserActor => ({
    async run(run) {
      if (run.signal.aborted) return failure(BROWSER_INTERRUPTED_MESSAGE)

      const claimed = await claimChannel({ macLink: args.macLink, target, run, now })
      if ('refused' in claimed) return claimed.refused

      const { place, ...input } = run.input
      const result = await exchange({
        channel: claimed.channel,
        request: {
          sessionId: target.sessionId,
          callId: run.callId,
          input,
          ...(run.files === undefined ? {} : { files: run.files }),
          ...(run.signIns === undefined ? {} : { signIns: run.signIns }),
        },
        timeoutMs,
        signal: run.signal,
        onStarted: run.onStarted,
      })
      return claimed.moved ? { ...result, notice: BROWSER_MOVED_NOTICE } : result
    },
  })

  return { of: actorOf }
}
