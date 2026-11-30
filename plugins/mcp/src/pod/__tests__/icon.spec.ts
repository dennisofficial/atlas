import { EDefinitionOrigin } from '@dltech/atlas-core'
import { EMPTY_MCP_CONTROL, type PodMcpControl } from '@dltech/atlas-plugin-sdk'
import { describe, expect, it } from 'bun:test'

import { EMcpViewStatus, type McpCloudRow } from '../../core'
import { MCP_TOOLS, mcpToolsResource } from '../resources'
import { mcpRosterDraftsOf, rowsOf } from '../roster'
import { McpSignInBook } from '../sign-in-book'
import { EMcpServerStatus, type McpToolsSnapshot } from '../snapshot'
import { fakeDaemon, loadTools, recordingRig, snapshotEventOf } from './support'

const ICON_URL = 'https://api.example/v1/mcp-icons/abc.png'

const stdio = { kind: 'stdio' as const, command: 'bun', args: ['run', 'server'] }

const docs: readonly McpCloudRow[] = [{ source: 'user', spec: { name: 'docs', transport: stdio } }]

const serverInfo = {
  name: 'docs',
  websiteUrl: 'https://docs.test',
  icons: [{ src: 'https://docs.test/i.png' }],
}

type IconArgs = Parameters<PodMcpControl['icon']>[0]

const controlOf = (icon: PodMcpControl['icon']): PodMcpControl => ({ ...EMPTY_MCP_CONTROL, icon })

const asked: IconArgs[] = []

const recordingControl = (answer: () => ReturnType<PodMcpControl['icon']>): PodMcpControl =>
  controlOf(async (args) => {
    asked.push(args)
    return await answer()
  })

describe('the icon of a connected mcp server', () => {
  it('asks the control with the name and the serverInfo, and records the icon on the row', async () => {
    asked.length = 0
    const daemon = fakeDaemon({ 's1.docs': { serverInfo } })
    const { snapshot } = await loadTools({
      daemon,
      rows: docs,
      mcp: recordingControl(async () => ({ light: ICON_URL })),
    })

    expect(asked).toEqual([{ name: 'docs', layer: EDefinitionOrigin.User, serverInfo }])
    expect(snapshot.servers[0]).toMatchObject({ serverInfo, icon: { light: ICON_URL } })
    expect(rowsOf(snapshot)[0]).toMatchObject({
      name: 'docs',
      status: EMcpViewStatus.Connected,
      icon: { light: ICON_URL },
    })
  })

  it('names the project layer of a project server', async () => {
    asked.length = 0
    const daemon = fakeDaemon({ 's1.docs': { serverInfo } })
    await loadTools({
      daemon,
      rows: [{ source: 'project', spec: { name: 'docs', transport: stdio } }],
      mcp: recordingControl(async () => undefined),
    })

    expect(asked[0]?.layer).toBe(EDefinitionOrigin.Project)
  })

  it('leaves the row without an icon when the control gives none', async () => {
    const daemon = fakeDaemon({ 's1.docs': {} })
    const { snapshot } = await loadTools({
      daemon,
      rows: docs,
      mcp: controlOf(async () => undefined),
    })

    expect(snapshot.servers[0]?.icon).toBeUndefined()
    expect(rowsOf(snapshot)[0]).not.toHaveProperty('icon')
  })

  it('still loads the server when the control throws', async () => {
    const daemon = fakeDaemon({ 's1.docs': { tools: [{ name: 'search' }] } })
    const { snapshot } = await loadTools({
      daemon,
      rows: docs,
      mcp: controlOf(async () => {
        throw new Error('logo api down')
      }),
    })

    expect(snapshot.servers[0]).toMatchObject({ status: EMcpServerStatus.Connected })
    expect(snapshot.servers[0]?.tools).toHaveLength(1)
    expect(snapshot.servers[0]?.icon).toBeUndefined()
  })

  it('gives up on a control that never answers', async () => {
    const daemon = fakeDaemon({ 's1.docs': {} })
    const resource = mcpToolsResource({
      config: { read: async () => ({ rows: docs, rejections: [] }) },
      connectTimeoutMs: 200,
      iconTimeoutMs: 20,
      signIns: new McpSignInBook(),
    })
    const { ctx } = recordingRig(daemon, {
      mcp: controlOf(() => new Promise(() => undefined)),
    })

    const snapshot = await resource.load({ ctx, directory: '/repo' })

    expect(snapshot.servers[0]).toMatchObject({ status: EMcpServerStatus.Connected })
    expect(snapshot.servers[0]?.icon).toBeUndefined()
  })

  it('still asks for a server that failed, with no serverInfo', async () => {
    asked.length = 0
    const daemon = fakeDaemon({
      's1.docs': { exit: { exitCode: 1, signal: null }, stderr: ['boom'] },
    })
    const { snapshot } = await loadTools({
      daemon,
      rows: docs,
      mcp: recordingControl(async () => ({ dark: ICON_URL })),
    })

    expect(asked).toEqual([{ name: 'docs', layer: EDefinitionOrigin.User }])
    expect(snapshot.servers[0]).toMatchObject({
      status: EMcpServerStatus.Failed,
      icon: { dark: ICON_URL },
    })
  })

  it('passes the http url to the control', async () => {
    asked.length = 0
    const original = globalThis.fetch
    globalThis.fetch = (async (_input: string | URL | Request) =>
      new Response('no', { status: 500 })) as typeof globalThis.fetch
    try {
      const daemon = fakeDaemon()
      await loadTools({
        daemon,
        rows: [
          {
            source: 'user',
            spec: {
              name: 'linear',
              transport: { kind: 'http', url: 'https://mcp.linear.app/mcp' },
            },
          },
        ],
        mcp: recordingControl(async () => undefined),
      })
    } finally {
      globalThis.fetch = original
    }

    expect(asked).toEqual([
      { name: 'linear', layer: EDefinitionOrigin.User, url: 'https://mcp.linear.app/mcp' },
    ])
  })
})

describe('the icon across loads', () => {
  const loadedOf = async (mcp: PodMcpControl): Promise<McpToolsSnapshot> => {
    const daemon = fakeDaemon({ 's1.docs': { serverInfo } })
    return (await loadTools({ daemon, rows: docs, mcp })).snapshot
  }

  it('carries the previous icon when the control answers nothing', async () => {
    const first = await loadedOf(controlOf(async () => ({ light: ICON_URL })))
    const daemon = fakeDaemon({ 's1.docs': { serverInfo } })

    const { snapshot } = await loadTools({
      daemon,
      rows: docs,
      mcp: controlOf(async () => undefined),
      records: [snapshotEventOf({ resource: MCP_TOOLS, value: first })],
    })

    expect(snapshot.servers[0]?.icon).toEqual({ light: ICON_URL })
  })

  it('carries the previous serverInfo when an attached stdio server sends none', async () => {
    const first = await loadedOf(controlOf(async () => undefined))
    asked.length = 0
    const daemon = fakeDaemon({ 's1.docs': { serverInfo } })
    await loadTools({ daemon, rows: docs })

    const { snapshot } = await loadTools({
      daemon,
      rows: docs,
      mcp: recordingControl(async () => ({ light: ICON_URL })),
      records: [snapshotEventOf({ resource: MCP_TOOLS, value: first })],
    })

    expect(asked).toEqual([{ name: 'docs', layer: EDefinitionOrigin.User, serverInfo }])
    expect(snapshot.servers[0]?.serverInfo).toEqual(serverInfo)
  })

  it('announces no second mcp-server-changed for the same icon', async () => {
    const mcp = controlOf(async () => ({ light: ICON_URL }))
    const first = await loadedOf(mcp)
    const second = await loadedOf(mcp)

    expect(mcpRosterDraftsOf({ previous: rowsOf(first), next: rowsOf(second) })).toEqual([])
    expect(
      mcpRosterDraftsOf({
        previous: rowsOf(first),
        next: rowsOf({ ...second, servers: [{ ...second.servers[0]!, icon: { dark: ICON_URL } }] }),
      }),
    ).toHaveLength(1)
  })

  it('announces the icon on the changed row', async () => {
    const first = await loadedOf(controlOf(async () => ({ light: ICON_URL })))
    const resource = mcpToolsResource({
      config: { read: async () => ({ rows: docs, rejections: [] }) },
      connectTimeoutMs: 200,
      signIns: new McpSignInBook(),
    })
    const { ctx } = recordingRig(fakeDaemon())

    const drafts = resource.announce?.(first, ctx) ?? []

    expect(drafts[0]).toMatchObject({
      type: 'mcp-server-changed',
      row: { name: 'docs', icon: { light: ICON_URL }, layer: EDefinitionOrigin.User },
    })
  })
})
