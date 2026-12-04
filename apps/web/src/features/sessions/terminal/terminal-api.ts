import type {
  TerminalExitInput,
  TerminalListInput,
  TerminalListOutput,
  TerminalMutationOutput,
  TerminalOpenInput,
  TerminalOpenOutput,
  TerminalReadInput,
  TerminalReadOutput,
  TerminalRenameInput,
  TerminalResizeInput,
  TerminalStreamAttachInput,
  TerminalWriteInput,
} from '@dltech/atlas-protocol'

import { api } from '@/lib/api-client'

import {
  createTerminalTransport,
  type TerminalStreamHandlers,
  type TerminalTransport,
  type TerminalTransportArgs,
} from './terminal-transport'

export type TerminalApi = {
  list: (input: TerminalListInput) => Promise<TerminalListOutput>
  open: (input: TerminalOpenInput) => Promise<TerminalOpenOutput>
  rename: (input: TerminalRenameInput) => Promise<TerminalMutationOutput>
  write: (input: TerminalWriteInput) => Promise<TerminalMutationOutput>
  resize: (input: TerminalResizeInput) => Promise<TerminalMutationOutput>
  close: (input: { sessionId: string; terminalId: string }) => Promise<TerminalMutationOutput>
  read: (input: TerminalReadInput) => Promise<TerminalReadOutput>
  exited: (input: TerminalExitInput) => Promise<TerminalMutationOutput>
}

const webTerminalApi: TerminalApi = {
  list: (input) => api.terminal.list.query(input),
  open: (input) => api.terminal.open.mutate(input),
  rename: (input) => api.terminal.rename.mutate(input),
  write: (input) => api.terminal.write.mutate(input),
  resize: (input) => api.terminal.resize.mutate(input),
  close: (input) => api.terminal.close.mutate(input),
  read: (input) => api.terminal.read.query(input),
  exited: (input) => api.terminal.exited.mutate(input),
}

const subscribe = (
  input: TerminalStreamAttachInput,
  handlers: TerminalStreamHandlers,
): { unsubscribe: () => void } => api.terminalStream.attach.subscribe(input, handlers)

const terminalSocket = {
  ticket: (input: { sessionId: string }) => api.terminal.ticket.mutate(input),
}

export type TerminalTransportOf = (
  args: Omit<TerminalTransportArgs, 'api' | 'subscribe' | 'socket'>,
) => TerminalTransport

export const terminalTransport: TerminalTransportOf = (args) =>
  createTerminalTransport({
    ...args,
    api: webTerminalApi,
    socket: terminalSocket,
    subscribe,
  })
