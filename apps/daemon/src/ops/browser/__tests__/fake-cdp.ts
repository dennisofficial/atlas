import { z } from 'zod'

const commandSchema = z.object({
  id: z.number(),
  method: z.string(),
  params: z.record(z.string(), z.unknown()).optional(),
})

export const FAKE_TARGET = 'TARGET-1'
export const FAKE_NEW_TARGET = 'TARGET-2'

export type FakeCall = { method: string; connection: number }

export const REFUSE = 'refuse'

export const never = (): Promise<never> => new Promise<never>(() => undefined)

export type FakeRespond = (call: FakeCall) => Promise<unknown> | typeof REFUSE | undefined

const resultOf = (method: string): Record<string, unknown> => {
  if (method === 'Target.attachToTarget') return { sessionId: 'CDP-SESSION' }
  if (method === 'Target.createTarget') return { targetId: FAKE_NEW_TARGET }
  return {}
}

export const startFakeCdp = (respond: FakeRespond = () => undefined) => {
  const calls: FakeCall[] = []
  let connections = 0

  const server = Bun.serve<{ connection: number }, never>({
    port: 0,
    hostname: '127.0.0.1',
    fetch: (request, serving) => {
      connections += 1
      return serving.upgrade(request, { data: { connection: connections } })
        ? undefined
        : new Response(null, { status: 400 })
    },
    websocket: {
      message: async (socket, message) => {
        const { id, method } = commandSchema.parse(JSON.parse(String(message)))
        const call = { method, connection: socket.data.connection }
        calls.push(call)
        const answer = respond(call)
        if (answer === REFUSE) {
          socket.send(JSON.stringify({ id, error: { message: `${method} was refused` } }))
          return
        }
        await answer
        if (method === 'Target.setDiscoverTargets') {
          const targetInfo = { targetId: FAKE_TARGET, type: 'page', url: 'http://site.test/' }
          socket.send(JSON.stringify({ method: 'Target.targetCreated', params: { targetInfo } }))
        }
        socket.send(JSON.stringify({ id, result: resultOf(method) }))
      },
    },
  })

  return {
    url: `ws://127.0.0.1:${server.port}/devtools`,
    sent: (method: string): number => calls.filter((call) => call.method === method).length,
    stop: async (): Promise<void> => {
      await server.stop(true)
    },
  }
}

export type FakeCdp = ReturnType<typeof startFakeCdp>
