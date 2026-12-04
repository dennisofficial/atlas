import {
  type TerminalReadOutput,
  type TerminalSocketClientFrame,
  type TerminalSocketCursor,
  type TerminalSocketServerFrame,
  type TerminalTicketOutput,
} from '@dltech/atlas-protocol'
import { ETerminalConnection } from '@dltech/atlas-ui/ai/terminal-states'

import { createTerminalSocketLane, type TerminalSocketFactory } from './terminal-socket-lane'

export {
  createTerminalSocketLane,
  type TerminalSocketFactory,
  type TerminalSocketHandlers,
  type TerminalSocketLane,
  type TerminalSocketLaneArgs,
  type TerminalSocketLike,
} from './terminal-socket-lane'

export type TerminalSocketArgs = {
  ticket: (input: { sessionId: string }) => Promise<TerminalTicketOutput>
  socketOf?: TerminalSocketFactory | undefined
  pingMs?: number | undefined
}

export type TerminalSocketStreamArgs = {
  sessionId: string
  socket: TerminalSocketArgs
  onOpen: () => void
  onClose: () => void
  onFallback: (cursors: readonly TerminalSocketCursor[]) => void
  onLost: (terminalId: string) => void
  onOutput: (frame: { terminalId: string; offset: number; data: Uint8Array }) => void
  onExit: (frame: { terminalId: string; exitCode: number | null; signal: string | null }) => void
  onLink: (state: ETerminalConnection) => void
  onClosed: (reason: 'asleep' | 'restarted' | 'detached') => void
  cursorOf: (terminalId: string) => number
  advance: (terminalId: string, offset: number, length: number) => void
  decode: (base64: string) => Uint8Array
}

export type TerminalSocketStream = {
  connect: (cursors: readonly TerminalSocketCursor[]) => void
  ready: () => boolean
  send: (frame: TerminalSocketClientFrame) => boolean
  read: (terminalId: string, offset: number) => Promise<TerminalReadOutput>
  close: () => void
}

export function createTerminalSocketStream(args: TerminalSocketStreamArgs): TerminalSocketStream {
  const lane = createTerminalSocketLane({
    sessionId: args.sessionId,
    ticket: args.socket.ticket,
    handlers: {
      onFrame: handleFrame,
      onClose: args.onClose,
      onFallback: args.onFallback,
    },
    ...(args.socket.socketOf === undefined ? {} : { socketOf: args.socket.socketOf }),
    ...(args.socket.pingMs === undefined ? {} : { pingMs: args.socket.pingMs }),
  })

  function handleFrame(frame: TerminalSocketServerFrame): void {
    if (frame.t === 'ready') {
      args.onOpen()
      return
    }
    if (frame.t === 'output') {
      const data = args.decode(frame.data)
      args.onOutput({ terminalId: frame.terminalId, offset: frame.offset, data })
      args.advance(frame.terminalId, frame.offset, data.length)
      return
    }
    if (frame.t === 'read') {
      const data = args.decode(frame.data)
      if (data.length > 0)
        args.onOutput({ terminalId: frame.terminalId, offset: frame.offset, data })
      args.advance(frame.terminalId, frame.offset, data.length)
      if (frame.exited !== null) args.onExit({ terminalId: frame.terminalId, ...frame.exited })
      return
    }
    if (frame.t === 'exit') {
      args.onExit({ terminalId: frame.terminalId, exitCode: frame.exitCode, signal: frame.signal })
      return
    }
    if (frame.t === 'gap') {
      void lane.read(frame.terminalId, args.cursorOf(frame.terminalId)).catch(() => undefined)
      return
    }
    if (frame.t === 'lost') {
      args.onLost(frame.terminalId)
      return
    }
    if (frame.t === 'pong') return
    args.onClosed(frame.reason === 'restarted' ? 'restarted' : 'detached')
    args.onLink(
      frame.reason === 'restarted' ? ETerminalConnection.Connecting : ETerminalConnection.Paused,
    )
  }

  return {
    connect: lane.connect,
    ready: lane.ready,
    send: lane.send,
    read: lane.read,
    close: lane.close,
  }
}
