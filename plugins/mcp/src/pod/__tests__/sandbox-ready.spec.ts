import { describe, expect, it } from 'bun:test'

import type { McpCloudRow } from '../../core'
import { mcpToolsResource } from '../resources'
import { McpSignInBook } from '../sign-in-book'
import { EMcpServerStatus } from '../snapshot'
import { fakeDaemon, fakeProxyControl, recordingRig } from './support'

const CONNECT_TIMEOUT_MS = 60

const stdio = { kind: 'stdio' as const, command: 'bun', args: ['run', 'server'] }

const rowsOf = (over: Partial<McpCloudRow['spec']> = {}): readonly McpCloudRow[] => [
  { source: 'user', spec: { name: 'docs', transport: stdio, ...over } },
]

const resourceOf = (rows: readonly McpCloudRow[]) =>
  mcpToolsResource({
    config: { read: async () => ({ rows, rejections: [] }) },
    connectTimeoutMs: CONNECT_TIMEOUT_MS,
    signIns: new McpSignInBook(),
  })

const gateOf = (): { promise: Promise<void>; open(): void } => {
  let open = (): void => undefined
  const promise = new Promise<void>((resolve) => {
    open = resolve
  })
  return { promise, open: () => open() }
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

describe('loading the MCP tools while the sandbox still wakes', () => {
  it('starts a sandbox server only once the sandbox answered, outside its connect timeout', async () => {
    const daemon = fakeDaemon({ 's1.docs': { tools: [{ name: 'search' }] } })
    const sandbox = gateOf()
    const { ctx } = recordingRig(daemon)
    const loading = resourceOf(rowsOf()).load({
      ctx,
      directory: '/repo',
      sandboxReady: sandbox.promise,
    })

    await sleep(CONNECT_TIMEOUT_MS * 2)
    expect(daemon.spawns).toEqual([])

    sandbox.open()
    const snapshot = await loading
    expect(snapshot.servers[0]?.status).toBe(EMcpServerStatus.Connected)
    expect(daemon.spawns.map((spawn) => spawn.serverId)).toEqual(['s1.docs'])
  })

  it('does not wait for the sandbox to reach a server that runs outside it', async () => {
    const proxy = fakeProxyControl({ online: false })
    const { ctx } = recordingRig(fakeDaemon(), { mcp: proxy.control })
    const snapshot = await resourceOf(rowsOf({ proxy: true })).load({
      ctx,
      directory: '/repo',
      sandboxReady: gateOf().promise,
    })

    expect(snapshot.servers[0]?.status).toBe(EMcpServerStatus.Unavailable)
  })
})
