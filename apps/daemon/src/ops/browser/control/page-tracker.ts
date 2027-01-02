import type { BrowserPageNavigation, Unsubscribe } from '@dltech/atlas-browser-engine'
import { z } from 'zod'

import type { CdpClient, CdpEvent } from './cdp-client'

const attachedSchema = z.object({ sessionId: z.string() })
const frameSchema = z.object({
  id: z.string(),
  url: z.string(),
  urlFragment: z.string().optional(),
  unreachableUrl: z.string().optional(),
})
const worldSchema = z.object({ executionContextId: z.number() })

const SAME_DOCUMENT = new Set(['sameDocument', 'historySameDocument'])

export const subscribe = <T>(set: Set<T>, handler: T): Unsubscribe => {
  set.add(handler)
  return () => {
    set.delete(handler)
  }
}

export const attachTarget = async (args: {
  client: CdpClient
  targetId: string
}): Promise<string> => {
  const reply = await args.client.send({
    method: 'Target.attachToTarget',
    params: { targetId: args.targetId, flatten: true },
  })
  return attachedSchema.parse(reply).sessionId
}

export const trackPage = (args: {
  client: CdpClient
  targetId: string
  url: () => string
  attachTimeoutMs: number
}) => {
  const { client, targetId, attachTimeoutMs } = args
  const navigations = new Set<(navigation: BrowserPageNavigation) => void>()
  const stops = new Set<() => void>()
  let session: string | undefined
  let url: string | undefined
  let loading = false
  let world: number | undefined

  const handleNavigated = (params: Record<string, unknown>): void => {
    const frame = frameSchema.safeParse(params.frame)
    if (!frame.success || frame.data.id !== targetId) return
    world = undefined
    url = frame.data.unreachableUrl ?? `${frame.data.url}${frame.data.urlFragment ?? ''}`
  }

  const handlers: Record<string, (params: Record<string, unknown>) => void> = {
    'Page.frameStartedNavigating': (params) => {
      const navigation = {
        url: String(params.url ?? ''),
        isMainFrame: params.frameId === targetId,
        isSameDocument: SAME_DOCUMENT.has(String(params.navigationType)),
      }
      for (const handler of [...navigations]) handler(navigation)
    },
    'Page.frameNavigated': handleNavigated,
    'Page.navigatedWithinDocument': (params) => {
      if (params.frameId === targetId) url = String(params.url)
    },
    'Page.frameStartedLoading': (params) => {
      if (params.frameId === targetId) loading = true
    },
    'Page.frameStoppedLoading': (params) => {
      if (params.frameId !== targetId) return
      loading = false
      for (const handler of [...stops]) handler()
    },
  }

  const stopListening = client.listen(({ method, params, sessionId }: CdpEvent) => {
    if (sessionId === undefined || sessionId !== session) return
    handlers[method]?.(params)
  })

  const attach = async (): Promise<string> => {
    session = await attachTarget({ client, targetId })
    await client.send({ method: 'Page.enable', sessionId: session })
    return session
  }

  const ready = new Promise<string>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('the sandbox browser did not attach to the tab')),
      attachTimeoutMs,
    )
    void attach()
      .then(resolve, reject)
      .finally(() => clearTimeout(timer))
  })
  ready.catch(() => undefined)

  const send = async (method: string, params?: Record<string, unknown>): Promise<unknown> => {
    const sessionId = await ready
    return client.send({ method, params, sessionId })
  }

  return {
    ready: async (): Promise<void> => {
      await ready
    },
    send,
    url: () => url ?? args.url(),
    moved: (next: string) => {
      url = next
    },
    isLoading: () => loading,
    onNavigationStart: (handler: (navigation: BrowserPageNavigation) => void) =>
      subscribe(navigations, handler),
    onLoadStop: (handler: () => void) => subscribe(stops, handler),
    world: async (): Promise<number> => {
      if (world !== undefined) return world
      const reply = await send('Page.createIsolatedWorld', {
        frameId: targetId,
        worldName: 'atlas',
      })
      world = worldSchema.parse(reply).executionContextId
      return world
    },
    forgetWorld: () => {
      world = undefined
    },
    dispose: () => {
      stopListening()
      navigations.clear()
      stops.clear()
    },
  }
}

export type PageTracker = ReturnType<typeof trackPage>
