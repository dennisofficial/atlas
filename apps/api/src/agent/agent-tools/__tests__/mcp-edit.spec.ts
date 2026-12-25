import { describe, expect, it } from 'bun:test'

import { InMemoryToolRegistry } from '@dltech/atlas-agent'
import { ECloudSetting, toThreadId, type ToolOutcome } from '@dltech/atlas-core'
import { EMcpServerScope } from '@dltech/atlas-wire/web'

import { EMcpServerMove } from '../../../_lib/mcp-server-move'
import { McpEditTool } from '../mcp-edit'
import { fakeCloudConfig, type FakeCloudConfig } from './support-cloud-config'

const invoke = (tool: McpEditTool, input: unknown): Promise<ToolOutcome> =>
  tool.invoke({
    input,
    signal: new AbortController().signal,
    idempotencyKey: 'key-1',
    projectDirectory: '/work/repo',
    activeWorktree: undefined,
    threadId: toThreadId('thr_1'),
  })

const toolFor = (fake: FakeCloudConfig = fakeCloudConfig()): McpEditTool =>
  new McpEditTool({ client: fake.client, projectId: fake.client.projectId })

const textOf = (outcome: ToolOutcome): string => (outcome.ok ? outcome.modelText : outcome.reason)

const HTTP = { kind: 'http', url: 'https://mcp.example.com/mcp' } as const

const STDIO = { kind: 'stdio', command: 'npx' } as const

const APPLIES = 'This session has the change now; other sessions get it at their next turn.'
const ADDED = `${APPLIES} Find its tools with tool_search. If it needs a sign-in, call operator_mcp_sign_in.`

describe('McpEditTool', () => {
  it('is the mcp-edit tool', () => {
    expect(toolFor().name).toBe('mcp-edit')
  })

  it('is eager, so the model calls it on the first request', () => {
    const [declaration] = new InMemoryToolRegistry([toolFor()]).declarations()
    expect(declaration?.deferred).toBeUndefined()
  })

  it('names the mcp servers setting as changed by every action but list', () => {
    const tool = toolFor()

    for (const action of ['add', 'remove', 'enable', 'disable', 'move']) {
      expect(tool.cloudSettingsChangedBy({ action, name: 'docs' })).toEqual([
        ECloudSetting.McpServers,
      ])
    }
    expect(tool.cloudSettingsChangedBy({ action: 'list' })).toEqual([])
    expect(tool.cloudSettingsChangedBy({ action: 'rename' })).toEqual([])
  })

  it('adds a server and lists it with its transport', async () => {
    const tool = toolFor()

    const added = await invoke(tool, { action: 'add', name: 'docs', transport: HTTP })
    expect(textOf(added)).toBe(`Set mcp server docs. ${ADDED}`)

    const list = await invoke(tool, { action: 'list' })
    expect(textOf(list)).toBe('mcp servers:\ndocs http https://mcp.example.com/mcp')
  })

  it('writes the group layer when the scope is group and reports a project with no group', async () => {
    const calls: (EMcpServerScope | undefined)[] = []
    const client = {
      projectId: 'proj-1',
      listMcpServers: async (scope?: EMcpServerScope) => {
        calls.push(scope)
        return []
      },
      readMcpServer: async () => null,
      putMcpServer: async (_server: { name: string }, scope?: EMcpServerScope) => {
        calls.push(scope)
        if (scope === EMcpServerScope.Group) {
          throw new Error('this project has no group, so it has no group mcp servers')
        }
      },
      removeMcpServer: async () => false,
      moveMcpServer: async () => EMcpServerMove.Missing,
    }
    const tool = new McpEditTool({ client, projectId: 'proj-1' })

    expect((await invoke(tool, { action: 'list', scope: 'group' })).ok).toBe(true)
    expect(calls).toEqual([EMcpServerScope.Group])

    const added = await invoke(tool, {
      action: 'add',
      name: 'docs',
      transport: HTTP,
      scope: 'group',
    })
    expect(textOf(added)).toBe('this project has no group, so it has no group mcp servers')
  })

  it('requires a transport to add a server', async () => {
    const outcome = await invoke(toolFor(), { action: 'add', name: 'docs' })
    expect(outcome).toEqual({ ok: false, reason: 'transport is required to add a server' })
  })

  it('disables a server, keeping its transport, then enables it again', async () => {
    const fake = fakeCloudConfig()
    const tool = toolFor(fake)
    await invoke(tool, { action: 'add', name: 'docs', transport: HTTP })

    const disabled = await invoke(tool, { action: 'disable', name: 'docs' })
    expect(textOf(disabled)).toBe(`Disabled mcp server docs. ${APPLIES}`)
    expect(textOf(await invoke(tool, { action: 'list' }))).toContain('(disabled)')

    const enabled = await invoke(tool, { action: 'enable', name: 'docs' })
    expect(textOf(enabled)).toBe(`Enabled mcp server docs. ${ADDED}`)
    expect(fake.servers.get('docs')).toEqual({
      name: 'docs',
      transport: HTTP,
      disabled: false,
      proxy: false,
    })
  })

  it('adds a proxied server, marks it in the list, and keeps the switch across disable and enable', async () => {
    const fake = fakeCloudConfig()
    const tool = toolFor(fake)

    await invoke(tool, { action: 'add', name: 'paper', transport: STDIO, proxy: true })
    expect(textOf(await invoke(tool, { action: 'list' }))).toBe(
      'mcp servers:\npaper stdio npx (on your Mac)',
    )

    await invoke(tool, { action: 'disable', name: 'paper' })
    expect(fake.servers.get('paper')?.proxy).toBe(true)

    await invoke(tool, { action: 'enable', name: 'paper' })
    expect(fake.servers.get('paper')).toEqual({
      name: 'paper',
      transport: STDIO,
      disabled: false,
      proxy: true,
    })
  })

  it('refuses to enable or disable a server that does not exist', async () => {
    const tool = toolFor()

    for (const action of ['enable', 'disable'] as const) {
      expect(await invoke(tool, { action, name: 'nope' })).toEqual({
        ok: false,
        reason: 'there is no mcp server "nope"',
      })
    }
  })

  it('refuses to enable a stored stub that has no transport', async () => {
    const fake = fakeCloudConfig()
    await fake.client.putMcpServer({ name: 'paused', transport: undefined, disabled: true })

    const outcome = await invoke(toolFor(fake), { action: 'enable', name: 'paused' })
    expect(outcome).toEqual({
      ok: false,
      reason: 'mcp server "paused" has no transport. Add a transport to enable it.',
    })
  })

  it('removes a server and refuses one that does not exist', async () => {
    const fake = fakeCloudConfig()
    const tool = toolFor(fake)
    await invoke(tool, { action: 'add', name: 'docs', transport: HTTP })

    expect(textOf(await invoke(tool, { action: 'remove', name: 'docs' }))).toBe(
      `Removed mcp server docs. ${APPLIES}`,
    )
    expect(await invoke(tool, { action: 'remove', name: 'docs' })).toEqual({
      ok: false,
      reason: 'there is no mcp server "docs"',
    })
  })

  it('moves a server to the scope named in to', async () => {
    const fake = fakeCloudConfig()
    const tool = toolFor(fake)
    await invoke(tool, { action: 'add', name: 'docs', transport: HTTP })

    expect(textOf(await invoke(tool, { action: 'move', name: 'docs', to: 'personal' }))).toBe(
      `Moved mcp server docs from project to personal with its sign-in. ${APPLIES}`,
    )
    expect(fake.moves).toEqual([
      { name: 'docs', from: EMcpServerScope.Project, to: EMcpServerScope.Personal },
    ])
  })

  it('refuses a move with no target, no such server, or no change of scope', async () => {
    const tool = toolFor()

    expect(await invoke(tool, { action: 'move', name: 'docs' })).toEqual({
      ok: false,
      reason: 'to is required to move a server',
    })
    expect(await invoke(tool, { action: 'move', name: 'docs', to: 'personal' })).toEqual({
      ok: false,
      reason: 'there is no project mcp server "docs"',
    })
    expect(await invoke(tool, { action: 'move', name: 'docs', to: 'project' })).toEqual({
      ok: false,
      reason: 'mcp server "docs" is already at the project scope',
    })
  })

  it('refuses a client bound to another project', async () => {
    const tool = new McpEditTool({
      client: fakeCloudConfig({ projectId: 'prj_2' }).client,
      projectId: 'prj_1',
    })

    expect(await invoke(tool, { action: 'list' })).toEqual({
      ok: false,
      reason: 'this session can only change its own project (prj_1), not prj_2',
    })
  })
})
