import { describe, expect, it } from 'bun:test'

import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'
import { type CallResult, type DaemonEventFrame, ECallStatus } from '@dltech/atlas-protocol'

import type { McpStdioTransport } from '../../core'
import { StdioClient } from '../stdio'
import { rig } from './rig'
import { fakeDaemon } from './support'

const serverId = 's1.docs'
const transport: McpStdioTransport = { kind: 'stdio', command: 'bun', args: ['run', 'server'] }

const settledTurns = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 5))

const gateOf = () => {
  const gate = Promise.withResolvers<void>()
  return { opened: gate.promise, open: () => gate.resolve() }
}

const burstingServer = () => {
  const daemon = fakeDaemon()
  const spawnGate = gateOf()
  const readGate = gateOf()
  const lines: { seq: number; line: string }[] = []
  const listeners: ((frame: DaemonEventFrame) => void)[] = []

  const print = (message: Record<string, unknown>): void => {
    const entry = { seq: lines.length + 1, line: JSON.stringify({ jsonrpc: '2.0', ...message }) }
    lines.push(entry)
    for (const listener of listeners)
      listener({ kind: 'event', event: { type: 'mcp.message', serverId, ...entry } })
  }

  const call: PluginPodContext['call'] = async (op, options): Promise<CallResult> => {
    if (op.op === 'mcp.spawn') {
      const seq = lines.length
      await spawnGate.opened
      return {
        status: ECallStatus.Ok,
        op: 'mcp.spawn',
        value: { serverId, pid: 1, attached: true, seq },
      }
    }
    if (op.op === 'mcp.read') {
      const snapshot = lines.filter((entry) => entry.seq > op.afterSeq)
      await readGate.opened
      return {
        status: ECallStatus.Ok,
        op: 'mcp.read',
        value: { lines: snapshot, stderr: [], ended: null },
      }
    }
    if (op.op === 'mcp.send') return { status: ECallStatus.Ok, op: 'mcp.send', value: null }
    return await daemon.call(op, options)
  }

  const ctx: PluginPodContext = {
    ...rig(daemon),
    call,
    onDaemonEvent: (listener) => {
      listeners.push(listener)
      return () => undefined
    },
  }
  const client = new StdioClient({ ctx, serverId, transport, specHash: 'h1', timeoutMs: 200 })
  return { client, print, spawnGate, readGate }
}

describe('a stdio client that attaches while the server prints a burst', () => {
  it('receives an answer printed after its catch-up read was taken', async () => {
    const { client, print, spawnGate, readGate } = burstingServer()
    print({ id: '1', result: {} })
    print({ id: '2', result: { tools: [] } })

    const connecting = client.connect()
    await settledTurns()
    print({ id: 'c2.0', result: { content: [] } })
    spawnGate.open()
    await settledTurns()
    print({ id: '1', result: { tools: [{ name: 'count', inputSchema: { type: 'object' } }] } })
    readGate.open()

    const connection = await connecting
    expect(connection.tools.map((tool) => tool.name)).toEqual(['count'])
  })
})
