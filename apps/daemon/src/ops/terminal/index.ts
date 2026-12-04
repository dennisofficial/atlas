import {
  CallFailureError,
  ECallFailure,
  type TerminalExit,
  type TerminalExitEvent,
  type TerminalOutputEvent,
} from '@dltech/atlas-protocol'
import { type DaemonGroupFactory, defineOp } from '@dltech/atlas-protocol/engine'

import type { DaemonOpsDeps } from '../deps'
import { TerminalHub } from './hub'
import { MAX_OPEN_TERMINALS, spawnPty } from './pty'
import { createScrollback } from './registry'

const EOF_GRACE_MS = 100

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

export const terminalGroup =
  (deps: DaemonOpsDeps): DaemonGroupFactory =>
  (ctx) => {
    const hub = deps.terminals ?? new TerminalHub()
    return {
      name: 'terminal',
      ops: [
        defineOp({
          op: 'terminal.open',
          run: async ({ op }) => {
            if (hub.size() >= MAX_OPEN_TERMINALS) {
              throw new CallFailureError({
                code: ECallFailure.InvalidInput,
                message: `the daemon already has ${MAX_OPEN_TERMINALS} terminals open`,
              })
            }
            const scrollback = createScrollback()
            const spawned = spawnPty({
              deps,
              cols: op.cols,
              rows: op.rows,
              ...(op.cwd === undefined ? {} : { cwd: op.cwd }),
              onChunk: (bytes) => {
                const offset = scrollback.push(bytes)
                const event: TerminalOutputEvent = {
                  type: 'terminal.output',
                  terminalId: op.terminalId,
                  offset,
                  data: Buffer.from(bytes).toString('base64'),
                }
                ctx.publish(event)
                hub.fanout(event)
              },
            })
            hub.add({ terminalId: op.terminalId, held: { spawned, scrollback } })
            void spawned.exited.then(async () => {
              await wait(EOF_GRACE_MS)
              const exit: TerminalExit = spawned.exitState()
              scrollback.finish(exit)
              hub.markExited(op.terminalId)
              const event: TerminalExitEvent = {
                type: 'terminal.exit',
                terminalId: op.terminalId,
                ...exit,
              }
              ctx.publish(event)
              hub.fanout(event)
            })
            return { terminalId: op.terminalId, pid: spawned.pid }
          },
        }),
        defineOp({
          op: 'terminal.write',
          run: async ({ op }) => {
            hub.write({ terminalId: op.terminalId, data: op.data })
            return null
          },
        }),
        defineOp({
          op: 'terminal.resize',
          run: async ({ op }) => {
            hub.resize({ terminalId: op.terminalId, cols: op.cols, rows: op.rows })
            return null
          },
        }),
        defineOp({
          op: 'terminal.close',
          run: async ({ op }) => {
            const held = hub.require(op.terminalId)
            held.spawned.killTree()
            return await held.scrollback.waitExit()
          },
        }),
        defineOp({
          op: 'terminal.read',
          run: async ({ op }) => hub.read({ terminalId: op.terminalId, offset: op.offset }),
        }),
      ],
      stop: () => hub.closeAll(),
    }
  }
