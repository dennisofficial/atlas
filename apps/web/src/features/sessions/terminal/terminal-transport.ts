import {
  terminalStreamFrameSchema,
  type TerminalOpenOutput,
  type TerminalReadOutput,
  type TerminalRow,
  type TerminalStreamAttachInput,
} from '@dltech/atlas-protocol'
import { ETerminalConnection } from '@dltech/atlas-ui/ai/terminal-states'

import type { TerminalApi } from './terminal-api'
import { bytesOf } from './terminal-bytes'
import { ETerminalOp, type TerminalProblem } from './terminal-model'
import {
  createTerminalSocketStream,
  type TerminalSocketArgs,
  type TerminalSocketStream,
} from './terminal-socket'

export type { TerminalApi } from './terminal-api'

export type TerminalCursor = { terminalId: string; offset: number }

export type TerminalStreamSubscription = { unsubscribe(): void }

export type TerminalStreamHandlers = {
  onData: (value: unknown) => void
  onError: (failure: unknown) => void
  onComplete: () => void
}

export type TerminalStreamClose = 'asleep' | 'restarted' | 'detached'

export type TerminalTransportArgs = {
  sessionId: string
  api: TerminalApi
  socket?: TerminalSocketArgs | undefined
  subscribe: (
    input: TerminalStreamAttachInput,
    handlers: TerminalStreamHandlers,
  ) => TerminalStreamSubscription
  onOutput: (frame: { terminalId: string; offset: number; data: Uint8Array }) => void
  onExit: (frame: { terminalId: string; exitCode: number | null; signal: string | null }) => void
  onClosed: (reason: TerminalStreamClose) => void
  onLink: (state: ETerminalConnection) => void
  onProblem: (problem: TerminalProblem | undefined) => void
}

export type TerminalTransport = {
  list: () => Promise<TerminalRow[]>
  open: (args: {
    cols: number
    rows: number
    cwd?: string | undefined
  }) => Promise<TerminalOpenOutput>
  write: (terminalId: string, data: string) => void
  resize: (terminalId: string, cols: number, rows: number) => void
  close: (terminalId: string) => Promise<void>
  rename: (terminalId: string, name: string) => Promise<void>
  read: (terminalId: string, offset: number) => Promise<TerminalReadOutput>
  reconnect: (cursors: readonly TerminalCursor[]) => void
  dispose: () => void
}

export { bytesOf } from './terminal-bytes'

const isFrameStream = (value: unknown): value is AsyncIterable<unknown> =>
  typeof (value as { [Symbol.asyncIterator]?: unknown } | null)?.[Symbol.asyncIterator] ===
  'function'

const PARKED_REASONS: readonly TerminalStreamClose[] = ['asleep']

const UNREACHABLE = "couldn't reach the session — retrying"

const messageOf = (failure: unknown): string => {
  const message = failure instanceof Error ? failure.message : undefined
  return message === undefined || message.length === 0 ? UNREACHABLE : message
}

export function createTerminalTransport(args: TerminalTransportArgs): TerminalTransport {
  const { sessionId, api } = args
  const offsets = new Map<string, number>()
  let subscription: TerminalStreamSubscription | undefined
  let token: symbol | undefined
  let disposed = false
  let queue: Promise<unknown> = Promise.resolve()
  const buffered = new Map<string, string>()
  const writing = new Set<string>()

  const report = (op: ETerminalOp, failure: unknown): void =>
    args.onProblem({ op, message: messageOf(failure) })

  const enqueue = (op: ETerminalOp, run: () => Promise<unknown>): void => {
    queue = queue.then(run).then(
      () => args.onProblem(undefined),
      (failure: unknown) => report(op, failure),
    )
  }

  const flush = (terminalId: string): void => {
    if (writing.has(terminalId)) return
    const data = buffered.get(terminalId)
    if (data === undefined) return
    buffered.delete(terminalId)
    writing.add(terminalId)
    enqueue(ETerminalOp.Write, () =>
      api.write({ sessionId, terminalId, data }).finally(() => {
        writing.delete(terminalId)
        if (!disposed) flush(terminalId)
      }),
    )
  }

  const cursorOf = (terminalId: string): number => offsets.get(terminalId) ?? 0

  const advance = (terminalId: string, offset: number, length: number): void => {
    const next = offset + length
    if (next > cursorOf(terminalId)) offsets.set(terminalId, next)
  }

  const closeSubscription = (): void => {
    subscription?.unsubscribe()
    subscription = undefined
    token = undefined
  }

  const dropStream = (failure?: unknown): void => {
    args.onProblem({ op: ETerminalOp.Stream, message: messageOf(failure) })
    args.onLink(ETerminalConnection.Paused)
    closeSubscription()
  }

  const catchUp = async (terminalId: string): Promise<void> => {
    const lane = socketStream
    if (lane?.ready() === true) {
      await lane.read(terminalId, cursorOf(terminalId)).catch(() => undefined)
      return
    }
    const offset = cursorOf(terminalId)
    const result = await api.read({ sessionId, terminalId, offset })
    if (disposed) return
    const data = bytesOf(result.data)
    if (data.length > 0) args.onOutput({ terminalId, offset: result.offset, data })
    advance(terminalId, result.offset, data.length)
    if (result.exited !== null) args.onExit({ terminalId, ...result.exited })
  }

  const handleFrame = (frame: ReturnType<typeof terminalStreamFrameSchema.parse>): void => {
    if (frame.type === 'ready') {
      args.onProblem(undefined)
      args.onLink(ETerminalConnection.Connected)
      return
    }
    if (frame.type === 'output') {
      const data = bytesOf(frame.data)
      args.onOutput({ terminalId: frame.terminalId, offset: frame.offset, data })
      advance(frame.terminalId, frame.offset, data.length)
      return
    }
    if (frame.type === 'gap') {
      void catchUp(frame.terminalId)
      return
    }
    if (frame.type === 'exit') {
      args.onExit({ terminalId: frame.terminalId, exitCode: frame.exitCode, signal: frame.signal })
      return
    }
    if (frame.type !== 'closed') {
      dropStream()
      return
    }
    args.onClosed(frame.reason)
    closeSubscription()
    if (frame.reason !== 'restarted' && PARKED_REASONS.includes(frame.reason)) {
      args.onLink(ETerminalConnection.Disconnected)
      return
    }
    args.onLink(
      frame.reason === 'restarted' ? ETerminalConnection.Connecting : ETerminalConnection.Paused,
    )
  }

  const handleValue = (value: unknown): void => {
    if (disposed) return
    const parsed = terminalStreamFrameSchema.safeParse(value)
    if (parsed.success) handleFrame(parsed.data)
  }

  const pump = (frames: AsyncIterable<unknown>): void => {
    void (async () => {
      for await (const frame of frames) {
        if (disposed) return
        handleValue(frame)
      }
    })()
  }

  const openStream = (cursors: readonly TerminalCursor[]): void => {
    const opened = Symbol('terminal-stream')
    token = opened
    const stillCurrent = (): boolean => token === opened && !disposed
    subscription = args.subscribe(
      { sessionId, cursors: cursors.map((cursor) => ({ ...cursor })) },
      {
        onData: (value) => (isFrameStream(value) ? pump(value) : handleValue(value)),
        onError: (failure) => {
          if (stillCurrent()) dropStream(failure)
        },
        onComplete: () => {
          if (stillCurrent()) dropStream()
        },
      },
    )
  }

  const socketStream: TerminalSocketStream | undefined =
    args.socket === undefined
      ? undefined
      : createTerminalSocketStream({
          sessionId,
          socket: args.socket,
          onOpen: () => {
            args.onProblem(undefined)
            args.onLink(ETerminalConnection.Connected)
          },
          onClose: () => {
            if (!disposed) dropStream()
          },
          onFallback: (cursors) => openStream(cursors),
          onOutput: args.onOutput,
          onExit: args.onExit,
          onLink: args.onLink,
          onClosed: args.onClosed,
          cursorOf,
          advance,
          decode: bytesOf,
        })

  return {
    list: async () => (await api.list({ sessionId })).terminals,
    open: async (open) => {
      const opened = await api
        .open({ sessionId, ...open, ...(open.cwd === undefined ? {} : { cwd: open.cwd }) })
        .then(
          (result) => {
            args.onProblem(undefined)
            return result
          },
          (failure: unknown) => {
            report(ETerminalOp.Open, failure)
            throw failure
          },
        )
      return opened
    },
    write: (terminalId, data) => {
      if (socketStream?.send({ t: 'input', terminalId, data }) === true) return
      buffered.set(terminalId, (buffered.get(terminalId) ?? '') + data)
      flush(terminalId)
    },
    resize: (terminalId, cols, rows) => {
      if (socketStream?.send({ t: 'resize', terminalId, cols, rows }) === true) return
      enqueue(ETerminalOp.Resize, () => api.resize({ sessionId, terminalId, cols, rows }))
    },
    close: async (terminalId) => {
      await api.close({ sessionId, terminalId })
    },
    rename: async (terminalId, name) => {
      await api.rename({ sessionId, terminalId, name })
    },
    read: (terminalId, offset) =>
      socketStream?.ready() === true
        ? socketStream.read(terminalId, offset)
        : api.read({ sessionId, terminalId, offset }),
    reconnect: (cursors) => {
      for (const cursor of cursors) offsets.set(cursor.terminalId, cursor.offset)
      closeSubscription()
      socketStream?.close()
      if (disposed) return
      args.onLink(ETerminalConnection.Connecting)
      if (socketStream === undefined) openStream(cursors)
      else socketStream.connect(cursors)
    },
    dispose: () => {
      disposed = true
      buffered.clear()
      closeSubscription()
      socketStream?.close()
    },
  }
}
