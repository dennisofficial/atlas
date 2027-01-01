import { z } from 'zod'

const envelopeSchema = z.object({
  id: z.number().optional(),
  method: z.string().optional(),
  sessionId: z.string().optional(),
  params: z.record(z.string(), z.unknown()).optional(),
  result: z.unknown().optional(),
  error: z.object({ message: z.string() }).optional(),
})

export type CdpCommand = {
  method: string
  params?: Record<string, unknown> | undefined
  sessionId?: string | undefined
}

export type CdpEvent = {
  method: string
  params: Record<string, unknown>
  sessionId: string | undefined
}

export type CdpClient = {
  send(command: CdpCommand): Promise<unknown>
  listen(handler: (event: CdpEvent) => void): () => void
  onClose(handler: () => void): void
  isOpen(): boolean
  close(): void
}

type Waiting = { resolve: (value: unknown) => void; reject: (error: Error) => void }

const CLOSED = 'the connection to the sandbox browser closed'

const opened = (args: { url: string; timeoutMs: number }): Promise<WebSocket> =>
  new Promise((resolve, reject) => {
    const socket = new WebSocket(args.url)
    const fail = (): void => {
      clearTimeout(timer)
      socket.close()
      reject(new Error('the sandbox browser did not accept a connection'))
    }
    const timer = setTimeout(fail, args.timeoutMs)
    socket.onerror = fail
    socket.onopen = () => {
      clearTimeout(timer)
      resolve(socket)
    }
  })

export const connectCdp = async (args: { url: string; timeoutMs: number }): Promise<CdpClient> => {
  const socket = await opened(args)
  const waiting = new Map<number, Waiting>()
  const listeners = new Set<(event: CdpEvent) => void>()
  const closers = new Set<() => void>()
  let last = 0
  let open = true

  const handleClose = (): void => {
    if (!open) return
    open = false
    for (const call of waiting.values()) call.reject(new Error(CLOSED))
    waiting.clear()
    for (const handler of closers) handler()
    closers.clear()
    listeners.clear()
  }

  socket.onclose = handleClose
  socket.onerror = handleClose
  socket.onmessage = (message) => {
    const { id, method, sessionId, params, result, error } = envelopeSchema.parse(
      JSON.parse(String(message.data)),
    )
    if (id !== undefined) {
      const call = waiting.get(id)
      waiting.delete(id)
      if (error === undefined) call?.resolve(result)
      else call?.reject(new Error(error.message))
      return
    }
    if (method === undefined) return
    for (const handler of [...listeners]) handler({ method, sessionId, params: params ?? {} })
  }

  return {
    send: (command) =>
      new Promise((resolve, reject) => {
        if (!open) {
          reject(new Error(CLOSED))
          return
        }
        last += 1
        waiting.set(last, { resolve, reject })
        socket.send(JSON.stringify({ id: last, ...command }))
      }),
    listen: (handler) => {
      listeners.add(handler)
      return () => {
        listeners.delete(handler)
      }
    },
    onClose: (handler) => {
      if (open) closers.add(handler)
      else handler()
    },
    isOpen: () => open,
    close: () => {
      socket.close()
      handleClose()
    },
  }
}
