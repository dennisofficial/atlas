type Reply = {
  id?: number
  result?: {
    targetId?: string
    sessionId?: string
    result?: { value?: unknown; objectId?: string }
    cookies?: { name: string }[]
  }
  error?: { message: string }
}

const LOAD_TIMEOUT_MS = 10_000

export const connectCdp = async (cdpUrl: string) => {
  const socket = new WebSocket(cdpUrl)
  await new Promise((resolve, reject) => {
    socket.onopen = resolve
    socket.onerror = reject
  })
  let last = 0
  const pending = new Map<number, (reply: Reply) => void>()
  socket.onmessage = (event) => {
    const reply: Reply = JSON.parse(String(event.data))
    if (reply.id !== undefined) pending.get(reply.id)?.(reply)
  }
  const send = (call: { method: string; params?: object; sessionId?: string | undefined }) =>
    new Promise<NonNullable<Reply['result']>>((resolve, reject) => {
      const id = ++last
      pending.set(id, (reply) =>
        reply.error ? reject(new Error(reply.error.message)) : resolve(reply.result ?? {}),
      )
      socket.send(JSON.stringify({ id, ...call }))
    })
  return { send, close: () => socket.close() }
}

export const openPage = async (args: { cdpUrl: string; url: string }) => {
  const { send, close } = await connectCdp(args.cdpUrl)
  const { targetId } = await send({ method: 'Target.createTarget', params: { url: args.url } })
  const { sessionId } = await send({
    method: 'Target.attachToTarget',
    params: { targetId, flatten: true },
  })
  const evaluate = async (expression: string): Promise<unknown> => {
    const { result } = await send({
      method: 'Runtime.evaluate',
      params: { expression, returnByValue: true, awaitPromise: true },
      sessionId,
    })
    return result?.value
  }

  const deadline = Date.now() + LOAD_TIMEOUT_MS
  while (
    (await evaluate(`location.href === '${args.url}' && document.readyState`)) !== 'complete'
  ) {
    if (Date.now() > deadline) throw new Error(`${args.url} did not load`)
    await Bun.sleep(20)
  }
  return { evaluate, close }
}
