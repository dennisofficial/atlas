import { z } from 'zod'

import type { OperatorActivity } from './activity'

export const MAC_ACTIVITY_PATH = '/desktop/mac-link/activity'

const bodySchema = z.object({ sessionId: z.string().min(1).max(200).optional() })

export type ActivityRouteHandler = (
  request: Request,
  pathname: string,
) => Promise<Response | undefined>

export const createActivityRoutes =
  ({ report }: { report: (activity: OperatorActivity) => void }): ActivityRouteHandler =>
  async (request, pathname) => {
    if (pathname !== MAC_ACTIVITY_PATH) return undefined
    if (request.method !== 'POST') return new Response('Method Not Allowed', { status: 405 })
    const parsed = bodySchema.safeParse(await request.json().catch(() => undefined))
    if (!parsed.success) return new Response('Bad Request', { status: 400 })
    report(parsed.data)
    return Response.json({ ok: true })
  }
