import type {
  TerminalOpenOutput,
  TerminalReadOutput,
  TerminalRow,
  TerminalStreamAttachInput,
} from '@dltech/atlas-protocol'
import type { ETerminalConnection } from '@dltech/atlas-ui/ai/terminal-states'

import type { TerminalApi } from './terminal-api'
import type { TerminalProblem } from './terminal-model'
import type { TerminalSocketArgs } from './terminal-socket'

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
  onLost: (terminalId: string) => void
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
