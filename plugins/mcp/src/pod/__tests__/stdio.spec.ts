import { EDaemonCapability } from '@dltech/atlas-protocol'
import { describe, expect, it } from 'bun:test'

import type { McpStdioTransport } from '../../core'
import { StdioClient } from '../stdio'
import { McpTransportError } from '../types'
import { rig } from './rig'
import { fakeDaemon, type FakeBehaviour } from './support'

const serverId = 's1.docs'

const transport: McpStdioTransport = { kind: 'stdio', command: 'bun', args: ['run', 'server'] }

const requestCapable = { capabilities: [EDaemonCapability.McpRequest] }

const clientOf = (args: {
  daemon: ReturnType<typeof fakeDaemon>
  timeoutMs?: number
  onExit?: (reason: string) => void
}): StdioClient =>
  new StdioClient({
    ctx: rig(args.daemon),
    serverId,
    transport,
    specHash: 'h1',
    ...(args.timeoutMs === undefined ? {} : { timeoutMs: args.timeoutMs }),
    ...(args.onExit === undefined ? {} : { onExit: args.onExit }),
  })

const thrownOf = async (run: Promise<unknown>): Promise<unknown> =>
  await run.catch((error: unknown) => error)

describe('a stdio connection', () => {
  it('carries the serverInfo of the initialize result', async () => {
    const daemon = fakeDaemon({
      [serverId]: {
        serverInfo: { name: 'docs', icons: [{ src: 'https://docs.test/i.png', theme: 'light' }] },
      },
    })

    const connection = await clientOf({ daemon }).connect()

    expect(connection.serverInfo).toEqual({
      name: 'docs',
      icons: [{ src: 'https://docs.test/i.png', theme: 'light' }],
    })
  })

  it('leaves no rejection behind when the first write fails and the client then closes', async () => {
    const unhandled: unknown[] = []
    const handleRejection = (reason: unknown): void => {
      unhandled.push(reason)
    }
    process.on('unhandledRejection', handleRejection)
    try {
      const daemon = fakeDaemon({ [serverId]: { sendFailure: 'pipe closed' } })
      const client = clientOf({ daemon })

      const error = await thrownOf(client.connect())
      await client.close()
      await new Promise((resolve) => setTimeout(resolve, 0))

      expect(error).toBeInstanceOf(McpTransportError)
      expect((error as Error).message).toContain('pipe closed')
      expect(unhandled).toEqual([])
    } finally {
      process.off('unhandledRejection', handleRejection)
    }
  })
})

describe('a stdio connection closed while a write is still in flight', () => {
  it('leaves no rejection behind', async () => {
    const unhandled: unknown[] = []
    const handleRejection = (reason: unknown): void => {
      unhandled.push(reason)
    }
    process.on('unhandledRejection', handleRejection)
    try {
      const daemon = fakeDaemon({ [serverId]: { sendHangs: true } })
      const client = clientOf({ daemon })

      void client.connect()
      await new Promise((resolve) => setTimeout(resolve, 0))
      await client.close()
      await new Promise((resolve) => setTimeout(resolve, 0))

      expect(unhandled).toEqual([])
    } finally {
      process.off('unhandledRejection', handleRejection)
    }
  })
})

describe('a stdio tool call', () => {
  it('goes through mcp.request when the daemon advertises it', async () => {
    const daemon = fakeDaemon({}, requestCapable)
    const client = clientOf({ daemon })

    await client.connect()
    expect(daemon.requests).toHaveLength(0)

    const result = await client.callTool({ name: 'search', input: { q: 'x' } })

    expect(result).toEqual({ content: [{ type: 'text', text: 'ok' }] })
    expect(daemon.requests).toEqual([
      {
        serverId,
        method: 'tools/call',
        params: { name: 'search', arguments: { q: 'x' } },
        timeoutMs: 30_000,
      },
    ])
  })

  it('carries the configured timeout into the request', async () => {
    const daemon = fakeDaemon({}, requestCapable)
    const client = clientOf({ daemon, timeoutMs: 1_234 })

    await client.connect()
    await client.callTool({ name: 'search', input: null })

    expect(daemon.requests[0]?.timeoutMs).toBe(1_234)
  })

  it('keeps mcp.send when the daemon does not advertise the capability', async () => {
    const daemon = fakeDaemon()
    const client = clientOf({ daemon })

    await client.connect()
    const result = await client.callTool({ name: 'search', input: { q: 'x' } })

    expect(result).toEqual({ content: [{ type: 'text', text: 'ok' }] })
    expect(daemon.requests).toHaveLength(0)
  })

  it('forwards the signal to the daemon call', async () => {
    const daemon = fakeDaemon({}, requestCapable)
    const client = clientOf({ daemon })
    const controller = new AbortController()

    await client.connect()
    await client.callTool({ name: 'search', input: {}, signal: controller.signal })

    expect(daemon.signals[0]).toBe(controller.signal)
  })

  it('fails with the message of a JSON-RPC error response', async () => {
    const behaviour: FakeBehaviour = {
      request: { kind: 'json-rpc-error', message: 'no such tool' },
    }
    const daemon = fakeDaemon({ [serverId]: behaviour }, requestCapable)
    const client = clientOf({ daemon })

    await client.connect()
    const error = await thrownOf(client.callTool({ name: 'search', input: {} }))

    expect(error).toBeInstanceOf(McpTransportError)
    expect((error as Error).message).toBe('no such tool')
  })

  it('fails as timed out', async () => {
    const behaviour: FakeBehaviour = { request: { kind: 'timed-out' } }
    const daemon = fakeDaemon({ [serverId]: behaviour }, requestCapable)
    const client = clientOf({ daemon })

    await client.connect()
    const error = await thrownOf(client.callTool({ name: 'search', input: {} }))

    expect(error).toBeInstanceOf(McpTransportError)
    expect((error as Error).message).toBe('request timed out')
  })

  it('reports a failed daemon call as unreachable', async () => {
    const behaviour: FakeBehaviour = { request: { kind: 'failure', message: 'the lease was lost' } }
    const daemon = fakeDaemon({ [serverId]: behaviour }, requestCapable)
    const client = clientOf({ daemon })

    await client.connect()
    const error = await thrownOf(client.callTool({ name: 'search', input: {} }))

    expect(error).toBeInstanceOf(McpTransportError)
    expect((error as Error).message).toBe('could not reach the server: the lease was lost')
  })

  it('reports the exit of the server and keeps it for the next call', async () => {
    const behaviour: FakeBehaviour = {}
    const daemon = fakeDaemon({ [serverId]: behaviour }, requestCapable)
    const exited: string[] = []
    const client = clientOf({ daemon, onExit: (reason) => void exited.push(reason) })

    await client.connect()
    behaviour.exit = { exitCode: 2, signal: null }
    behaviour.stderr = ['bad config']

    const error = await thrownOf(client.callTool({ name: 'search', input: {} }))

    expect(error).toBeInstanceOf(McpTransportError)
    expect((error as Error).message).toBe('the server exited with code 2')
    expect((error as McpTransportError).stderr).toEqual(['bad config'])
    expect(exited).toEqual(['the server exited with code 2'])
    expect(await thrownOf(client.callTool({ name: 'search', input: {} }))).toBe(error)
  })

  it('settles one server exit once when the event and the request both report it', async () => {
    const behaviour: FakeBehaviour = {}
    const daemon = fakeDaemon({ [serverId]: behaviour }, requestCapable)
    const exited: string[] = []
    const client = clientOf({ daemon, onExit: (reason) => void exited.push(reason) })

    await client.connect()
    behaviour.exit = { exitCode: 2, signal: null }
    behaviour.stderr = ['bad config']

    daemon.kill(serverId, { exitCode: 2, signal: null })
    const first = await thrownOf(client.callTool({ name: 'search', input: {} }))
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(first).toBeInstanceOf(McpTransportError)
    expect((first as Error).message).toBe('the server exited with code 2')
    expect(exited).toEqual(['the server exited with code 2'])

    const second = await thrownOf(client.callTool({ name: 'search', input: {} }))

    expect(second).toBeInstanceOf(McpTransportError)
    expect((second as Error).message).toBe('the server exited with code 2')
    expect((second as McpTransportError).stderr).toEqual(['bad config'])
    expect(exited).toEqual(['the server exited with code 2'])
  })
})
