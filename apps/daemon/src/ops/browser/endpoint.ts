import { createServer } from 'node:net'

import { z } from 'zod'

const LOOPBACK = '127.0.0.1'

const versionSchema = z.object({ webSocketDebuggerUrl: z.string().min(1) })

export const freePort = (): Promise<number> =>
  new Promise((resolve, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, LOOPBACK, () => {
      const address = server.address()
      server.close(() => {
        if (address === null || typeof address === 'string') {
          reject(new Error('the loopback interface handed out no port'))
          return
        }
        resolve(address.port)
      })
    })
  })

export const askToClose = (args: { url: string; timeoutMs: number }): Promise<boolean> =>
  new Promise((resolve) => {
    const socket = new WebSocket(args.url)
    const settle = (asked: boolean): void => {
      clearTimeout(timer)
      socket.close()
      resolve(asked)
    }
    const timer = setTimeout(() => settle(false), args.timeoutMs)
    socket.onopen = () => socket.send(JSON.stringify({ id: 1, method: 'Browser.close' }))
    socket.onmessage = () => settle(true)
    socket.onerror = () => settle(false)
  })

export const debuggerUrlOf = async (args: {
  port: number
  timeoutMs: number
}): Promise<string | undefined> => {
  try {
    const response = await fetch(`http://${LOOPBACK}:${args.port}/json/version`, {
      signal: AbortSignal.timeout(args.timeoutMs),
    })
    return versionSchema.parse(await response.json()).webSocketDebuggerUrl
  } catch {
    return undefined
  }
}
