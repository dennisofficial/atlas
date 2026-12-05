import { afterEach, describe, expect, it } from 'bun:test'

import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'
import type { DaemonEventFrame } from '@dltech/atlas-protocol'

import type { McpStdioTransport } from '../../core'
import { StdioClient } from '../stdio'
import { rig } from './rig'
import { fakeDaemon } from './support'

const serverId = 's1.docs'

const transport: McpStdioTransport = { kind: 'stdio', command: 'bun', args: ['run', 'server'] }

const unhandled: unknown[] = []
const handleUnhandledRejection = (reason: unknown): void => {
  unhandled.push(reason)
}

afterEach(() => {
  process.off('unhandledRejection', handleUnhandledRejection)
})

const fencedReads = () => {
  const daemon = fakeDaemon({ [serverId]: {} })
  const listeners: ((frame: DaemonEventFrame) => void)[] = []
  const base = rig(daemon)
  const ctx: PluginPodContext = {
    ...base,
    call: (op, options) =>
      op.op === 'mcp.read'
        ? Promise.reject(new Error('session s1 closed its daemon link'))
        : daemon.call(op, options),
    onDaemonEvent: (listener) => {
      listeners.push(listener)
      return daemon.onDaemonEvent(listener)
    },
  }
  const emit = (frame: DaemonEventFrame): void => {
    for (const listener of listeners) listener(frame)
  }
  const exited: string[] = []
  const client = new StdioClient({
    ctx,
    serverId,
    transport,
    specHash: 'h1',
    onExit: (reason) => void exited.push(reason),
  })
  return { daemon, client, emit, exited }
}

const drained = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 20))

describe('a stdio connection whose daemon link closes while it reads', () => {
  it('leaves no rejection behind when it catches up on dropped lines', async () => {
    process.on('unhandledRejection', handleUnhandledRejection)
    unhandled.length = 0
    const { client, emit } = fencedReads()
    await client.connect()

    emit({ kind: 'event', event: { type: 'mcp.dropped', serverId, seq: 9 } })
    await drained()

    expect(unhandled).toEqual([])
  })

  it('still reports the exit of the server when the closing read fails', async () => {
    process.on('unhandledRejection', handleUnhandledRejection)
    unhandled.length = 0
    const { client, daemon, exited } = fencedReads()
    await client.connect()

    daemon.kill(serverId, { exitCode: 0, signal: null })
    await drained()

    expect(unhandled).toEqual([])
    expect(exited).toEqual(['the server exited with code 0'])
  })
})
