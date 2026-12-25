import {
  browserActivitySchema,
  browserRequestSchema,
  browserResultSchema,
  type BrowserRequest,
  type JsonRpcMessage,
} from '@dltech/atlas-protocol/mac-link'

import { errnoReason, type MacMcpChannel, type MacMcpChannelArgs } from './channel'

const BROWSER_METHOD = 'browser'

const MAX_LINE_BYTES = 16 * 1024 * 1024

const NO_RESULT = 'The Mac did not answer the browser action'

export const UNREADABLE_RESULT =
  'The Mac sent a browser result it could not read back, so it is unknown whether the action happened'

const cancelled = (id: JsonRpcMessage['id'], message: string): JsonRpcMessage => ({
  jsonrpc: '2.0',
  id,
  result: { ok: false, message },
})

const keyOf = (id: JsonRpcMessage['id']): string => String(id)

export const openBrowserChannel = (
  args: MacMcpChannelArgs & {
    sessionId: string
    endpoint: string
    secret: string
    fetch?: typeof fetch
  },
): Promise<MacMcpChannel> => {
  const doFetch = args.fetch ?? fetch
  const active = new Map<string, AbortController>()
  let closed = false
  let used = args.now()

  const finish = (reason: string): void => {
    if (closed) return
    closed = true
    for (const controller of active.values()) controller.abort()
    active.clear()
    args.emit({ type: 'closed', channelId: args.channelId, reason })
  }

  const reply = (message: JsonRpcMessage): void => {
    if (closed) return
    args.emit({ type: 'rpc', channelId: args.channelId, message })
  }

  const run = async (
    id: JsonRpcMessage['id'],
    request: BrowserRequest,
    controller: AbortController,
  ): Promise<void> => {
    let response: Response
    try {
      response = await doFetch(args.endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-atlas-desktop-secret': args.secret },
        body: JSON.stringify(request),
        signal: controller.signal,
      })
    } catch (error) {
      if (controller.signal.aborted) return
      reply(cancelled(id, `The Mac could not run the browser action: ${errnoReason(error)}`))
      return
    }
    if (!response.ok) {
      reply(cancelled(id, `The Mac could not run the browser action (${response.status})`))
      return
    }
    if (response.body === null) {
      reply(cancelled(id, NO_RESULT))
      return
    }
    const decoder = new TextDecoder()
    let buffer = ''
    let answered = false
    let unreadable = false
    const handleLine = (line: string): void => {
      if (line.trim() === '') return
      let parsed: unknown
      try {
        parsed = JSON.parse(line)
      } catch {
        return
      }
      if (typeof parsed !== 'object' || parsed === null) return
      const started = Reflect.get(parsed, 'started')
      if (started !== undefined) {
        const activity = browserActivitySchema.safeParse(started)
        if (!activity.success) {
          args.log('dropped a browser activity that is not parseable')
          return
        }
        used = args.now()
        reply({ jsonrpc: '2.0', method: 'browser.started', params: activity.data })
        return
      }
      const outcome = browserResultSchema.safeParse(Reflect.get(parsed, 'result'))
      if (!outcome.success) {
        unreadable = true
        args.log('dropped a browser result that is not parseable')
        return
      }
      answered = true
      used = args.now()
      reply({ jsonrpc: '2.0', id, result: outcome.data })
    }
    try {
      for await (const chunk of response.body) {
        buffer += decoder.decode(chunk, { stream: true })
        const parts = buffer.split('\n')
        buffer = parts.pop() ?? ''
        for (const line of parts) handleLine(line)
        if (buffer.length > MAX_LINE_BYTES) buffer = ''
      }
      if (buffer !== '') handleLine(buffer)
    } catch (error) {
      if (controller.signal.aborted) return
      args.log(`the browser stream failed: ${errnoReason(error)}`)
    }
    if (!answered && !controller.signal.aborted) {
      reply(cancelled(id, unreadable ? UNREADABLE_RESULT : NO_RESULT))
    }
  }

  const send = (message: JsonRpcMessage): void => {
    if (closed) return
    used = args.now()
    if (message.method !== BROWSER_METHOD) {
      if (message.id === undefined || message.id === null) return
      reply({
        jsonrpc: '2.0',
        id: message.id,
        error: { code: -32601, message: 'This channel only answers browser requests' },
      })
      return
    }
    const id = message.id
    if (id === undefined || id === null) return
    const parsed = browserRequestSchema.safeParse(message.params)
    if (!parsed.success || id !== parsed.data.callId) {
      reply(cancelled(id, 'Invalid browser request'))
      return
    }
    if (parsed.data.sessionId !== args.sessionId) {
      reply(cancelled(id, 'This browser belongs to another session'))
      return
    }
    const key = keyOf(id)
    if (active.has(key)) {
      reply(cancelled(id, 'That browser call is already running'))
      return
    }
    const controller = new AbortController()
    active.set(key, controller)
    void run(id, parsed.data, controller).finally(() => {
      if (active.get(key) === controller) active.delete(key)
    })
  }

  const close = (reason: string): void => {
    finish(reason)
  }

  return Promise.resolve({ send, close, lastUsedAt: () => used })
}
