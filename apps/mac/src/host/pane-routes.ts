import { z } from 'zod'

export const PANE_PATH = '/desktop/pane'

const RECT = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number().nonnegative(),
  height: z.number().nonnegative(),
})

const URL = z.string().min(1)

const RADIUS = z.number().nonnegative().optional()

const TARGET = { id: z.string().min(1).optional() }

const PROFILE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

const PROFILE_ID = z.literal('default').or(z.string().regex(PROFILE_UUID))

const HISTORY = z
  .object({
    entries: z.array(URL).min(1),
    index: z.number().int().min(0),
  })
  .refine((history) => history.index < history.entries.length, 'index names a history entry')

export const paneCommandSchema = z.discriminatedUnion('kind', [
  z.object({
    ...TARGET,
    kind: z.literal('show'),
    url: URL,
    rect: RECT,
    radius: RADIUS,
    history: HISTORY.optional(),
    profileId: PROFILE_ID.optional(),
  }),
  z.object({ ...TARGET, kind: z.literal('hide') }),
  z.object({ ...TARGET, kind: z.literal('setRect'), rect: RECT, radius: RADIUS }),
  z.object({ ...TARGET, kind: z.literal('navigate'), url: URL }),
  z.object({ ...TARGET, kind: z.literal('back') }),
  z.object({ ...TARGET, kind: z.literal('forward') }),
  z.object({ ...TARGET, kind: z.literal('reload') }),
  z.object({ ...TARGET, kind: z.literal('reloadIgnoringCache') }),
  z.object({ ...TARGET, kind: z.literal('zoom'), direction: z.enum(['in', 'out', 'reset']) }),
  z.object({
    ...TARGET,
    kind: z.literal('find'),
    text: z.string().min(1),
    forward: z.boolean(),
    next: z.boolean(),
  }),
  z.object({ ...TARGET, kind: z.literal('stopFind') }),
  z.object({ ...TARGET, kind: z.literal('stop') }),
  z.object({ ...TARGET, kind: z.literal('focus') }),
  z.object({ ...TARGET, kind: z.literal('close') }),
  z.object({ kind: z.literal('closeSession'), sessionId: z.string().min(1).max(200) }),
  z.object({ kind: z.literal('overlay'), open: z.boolean() }),
  z.object({ ...TARGET, kind: z.literal('setObscured'), obscured: z.boolean() }),
])

export type PaneCommand = z.infer<typeof paneCommandSchema>

export type PaneReply = { ok: true } | { ok: false; error: string }

export interface IPanePort {
  send: (command: PaneCommand) => Promise<PaneReply>
}

export type PaneHandler = (request: Request, pathname: string) => Promise<Response | undefined>

export function createPaneHandler({ pane }: { pane: IPanePort }): PaneHandler {
  return async (request, pathname) => {
    if (pathname !== PANE_PATH) return undefined
    if (request.method !== 'POST') return new Response('Method Not Allowed', { status: 405 })
    const body = await request.json().catch(() => null)
    const parsed = paneCommandSchema.safeParse(body)
    if (!parsed.success)
      return Response.json({ ok: false, error: 'invalid command' }, { status: 400 })
    return Response.json(await pane.send(parsed.data))
  }
}
