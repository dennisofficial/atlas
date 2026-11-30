import type { TerminalExitWire, TerminalOutputWire } from '@dltech/atlas-wire/web'

import type { EClientRequest } from '../channel-wire'
import { RemoteRequestFailed } from '../remote-request-errors'

type SentRequest = {
  op: EClientRequest
  params: unknown
  answer: (data: unknown) => void
  refuse: (data: unknown) => void
}

export const fakeRequestChannel = () => {
  const sent: SentRequest[] = []
  const outputs = new Set<(output: TerminalOutputWire) => void>()
  const exits = new Set<(exit: TerminalExitWire) => void>()

  const last = (): SentRequest => {
    const request = sent.at(-1)
    if (request === undefined) throw new Error('no request sent')
    return request
  }

  return {
    channel: {
      request: (args: { op: EClientRequest; params: unknown }): Promise<unknown> =>
        new Promise((resolve, reject) => {
          sent.push({
            ...args,
            answer: resolve,
            refuse: (data) => reject(new RemoteRequestFailed({ op: args.op, data })),
          })
        }),
      onTerminalOutput: (listener: (output: TerminalOutputWire) => void) => {
        outputs.add(listener)
        return () => void outputs.delete(listener)
      },
      onTerminalExit: (listener: (exit: TerminalExitWire) => void) => {
        exits.add(listener)
        return () => void exits.delete(listener)
      },
    },
    last,
    emitOutput: (output: TerminalOutputWire) => {
      for (const listener of outputs) listener(output)
    },
    emitExit: (exit: TerminalExitWire) => {
      for (const listener of exits) listener(exit)
    },
  }
}
