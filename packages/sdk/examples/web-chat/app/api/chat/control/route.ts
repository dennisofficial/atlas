import { z } from 'zod'

import { beginTurn, ownerTurn, settleTurn, threadStatus } from '../../agents'

const controlRequest = z.object({
  id: z.string().regex(/^[\w-]{1,64}$/),
  action: z.enum(['stop', 'resume']),
})

export async function POST(request: Request) {
  const parsed = controlRequest.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return new Response('Expected a chat id and an action.', { status: 400 })

  const { id, action } = parsed.data

  if (action === 'stop') {
    const turn = ownerTurn(id)
    if (turn === undefined) return Response.json({ status: (await threadStatus(id)).status })
    const status = await turn.agent.stop()
    turn.controller.abort()
    return Response.json({ status: status.status })
  }

  const turn = beginTurn(id)
  if (turn === undefined) {
    return Response.json({ status: (await threadStatus(id)).status }, { status: 409 })
  }
  try {
    await turn.agent.resume()
    return Response.json({ status: (await turn.agent.status()).status })
  } finally {
    settleTurn({ threadId: id, turn })
  }
}
