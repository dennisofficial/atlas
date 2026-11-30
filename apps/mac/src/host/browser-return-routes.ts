import { startLoopbackReturn, type LoopbackReturn } from '@dltech/atlas-client/loopback'
import { EReturnSurface, stateOfStartLink, type ReturnOutcome } from '@dltech/atlas-core'
import { z } from 'zod'

type Attempt = { loopback: LoopbackReturn; outcome?: ReturnOutcome | undefined; done: boolean }
export type BrowserReturnHandler = (
  request: Request,
  pathname: string,
) => Promise<Response | undefined>

const PREFIX = '/desktop/browser-return'
const MAX_ATTEMPTS = 32
const startSchema = z.object({ url: z.string().min(1) })
const stopSchema = z.object({ state: z.string().min(1) })
const COPY = {
  connected: 'Done.',
  failed: (reason?: string | undefined) =>
    `Couldn't finish the sign-in: ${reason ?? 'the browser did not come back'}.`,
}
const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : 'The browser could not be opened'

const originOf = (url: string): string | undefined => {
  try {
    return new URL(url).origin
  } catch {
    return undefined
  }
}

export function createBrowserReturnRoutes(args: {
  apiOrigin: string
  open: (url: string) => unknown
}): { handler: BrowserReturnHandler; stop: () => void } {
  const attempts = new Map<string, Attempt>()
  const apiOrigin = originOf(args.apiOrigin)

  const settle = async (attempt: Attempt): Promise<void> => {
    const outcome = await attempt.loopback.outcome
    attempt.outcome = outcome
    attempt.done = true
  }
  const forget = (state: string): void => {
    attempts.get(state)?.loopback.stop()
    attempts.delete(state)
  }
  const stop = (): void => {
    for (const attempt of attempts.values()) attempt.loopback.stop()
  }
  const start = async (request: Request): Promise<Response> => {
    const parsed = startSchema.safeParse(await request.json().catch(() => undefined))
    if (!parsed.success) return new Response('Bad Request', { status: 400 })
    const { url } = parsed.data
    const state = stateOfStartLink(url)
    if (state === undefined || apiOrigin === undefined || originOf(url) !== apiOrigin)
      return new Response('Bad Request', { status: 400 })
    forget(state)
    let launched: unknown
    try {
      const loopback = startLoopbackReturn({
        url,
        copy: COPY,
        surface: EReturnSurface.Desktop,
        open: (href) => {
          launched = args.open(href)
          return launched
        },
      })
      if ((await Promise.resolve(launched).catch(() => false)) === false) {
        loopback.stop()
        return Response.json(
          { fallback: true, reason: 'The browser could not be opened' },
          { status: 502 },
        )
      }
      const attempt: Attempt = { loopback, done: false }
      if (attempts.size >= MAX_ATTEMPTS) {
        const oldest = attempts.keys().next().value
        if (oldest !== undefined) forget(oldest)
      }
      attempts.set(state, attempt)
      void settle(attempt)
      return Response.json({ state })
    } catch (error) {
      return Response.json({ fallback: true, reason: reasonOf(error) }, { status: 502 })
    }
  }
  const status = (request: Request): Response => {
    const state = new URL(request.url).searchParams.get('state')
    const attempt = state === null ? undefined : attempts.get(state)
    if (attempt === undefined) return new Response('Not Found', { status: 404 })
    const body = !attempt.done
      ? { pending: true }
      : attempt.outcome === undefined
        ? { pending: false }
        : { pending: false, outcome: attempt.outcome }
    return Response.json(body, { headers: { 'cache-control': 'no-store' } })
  }

  const handler: BrowserReturnHandler = async (request, pathname) => {
    if (pathname === `${PREFIX}/start` && request.method === 'POST') return start(request)
    if (pathname === `${PREFIX}/status` && request.method === 'GET') return status(request)
    if (pathname === `${PREFIX}/stop` && request.method === 'POST') {
      const parsed = stopSchema.safeParse(await request.json().catch(() => undefined))
      if (!parsed.success) return new Response('Bad Request', { status: 400 })
      attempts.get(parsed.data.state)?.loopback.stop()
      return new Response(null, { status: 204 })
    }
    return undefined
  }
  return { handler, stop }
}
