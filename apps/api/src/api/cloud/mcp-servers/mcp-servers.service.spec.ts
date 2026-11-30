import { BadRequestException } from '@nestjs/common'
import { beforeEach, describe, expect, it } from 'bun:test'
import { EnvService } from '../../../_core/config/env/env.service'
import { SecretCipherService } from '../../../_lib/crypto/secret-cipher.service'
import { db } from '@dltech/atlas-db'
import { seedUser, useTestDatabase } from '@dltech/atlas-db/testing'
import { EMcpServerScope } from '@dltech/atlas-wire'
import type { McpServersService } from './mcp-servers.service'
import { mcpServersServiceOf } from './mcp-servers.service.fixture'
import { EMcpTransportKind, type McpSpecDraft, type McpTransportDraft } from './mcp-servers.types'
import { MCP_SERVER_COLUMNS } from '../../../_lib/mcp-server-columns'

const HEX_KEY = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2'

const USER_A = 'user-a'
const USER_B = 'user-b'

function stdioTransport(extra?: Partial<McpTransportDraft>): McpTransportDraft {
  return { kind: EMcpTransportKind.Stdio, command: 'npx', args: ['-y', 'some-server'], ...extra }
}

function httpTransport(extra?: Partial<McpTransportDraft>): McpTransportDraft {
  return {
    kind: EMcpTransportKind.Http,
    url: 'https://mcp.example.com/sse',
    headers: { authorization: 'Bearer token' },
    ...extra,
  }
}

describe('McpServersService', () => {
  const database = useTestDatabase()
  const servers = () => db.orm.public.McpServer.select(...MCP_SERVER_COLUMNS).all()
  let service: McpServersService

  beforeEach(async () => {
    for (const id of [USER_A, USER_B]) await seedUser({ db: database().db, id })
    service = mcpServersServiceOf(
      new SecretCipherService(new EnvService({ SECRETS_ENCRYPTION_KEY: HEX_KEY })),
    )
  })

  it('put seals the spec and list returns it opened', async () => {
    await service.put({
      scope: EMcpServerScope.Personal,
      userId: USER_A,
      name: 'fs',
      spec: { transport: stdioTransport() },
    })

    const stored = (await servers())[0]
    expect(stored?.id).toMatch(/^mcp_/)
    expect(stored?.sealedSpec).not.toContain('some-server')

    const listed = await service.list({ scope: EMcpServerScope.Personal, userId: USER_A })
    expect<unknown>(listed).toEqual([
      {
        name: 'fs',
        transport: { kind: 'stdio', command: 'npx', args: ['-y', 'some-server'] },
        updatedAt: stored?.updatedAt.toISOString(),
      },
    ])
  })

  it('accepts an http transport with headers', async () => {
    await service.put({
      scope: EMcpServerScope.Personal,
      userId: USER_A,
      name: 'remote',
      spec: { transport: httpTransport() },
    })

    expect<unknown>(
      (await service.list({ scope: EMcpServerScope.Personal, userId: USER_A }))[0]?.transport,
    ).toEqual({
      kind: 'http',
      url: 'https://mcp.example.com/sse',
      headers: { authorization: 'Bearer token' },
    })
  })

  it('round-trips the proxy switch and keeps the command sealed', async () => {
    await service.put({
      scope: EMcpServerScope.Personal,
      userId: USER_A,
      name: 'paper',
      spec: { transport: stdioTransport({ command: 'paper-mcp' }), proxy: true },
    })

    const stored = (await servers())[0]
    expect(stored?.sealedSpec).not.toContain('paper-mcp')

    const listed = await service.list({ scope: EMcpServerScope.Personal, userId: USER_A })
    expect(listed[0]).toMatchObject({ name: 'paper', proxy: true })
  })

  it('accepts a disabled server with no transport', async () => {
    await service.put({
      scope: EMcpServerScope.Personal,
      userId: USER_A,
      name: 'paused',
      spec: { disabled: true },
    })

    const listed = await service.list({ scope: EMcpServerScope.Personal, userId: USER_A })
    expect(listed[0]).toMatchObject({ name: 'paused', disabled: true })
    expect(listed[0]).not.toHaveProperty('transport')
  })

  it('rejects a server that is neither disabled nor carrying a transport', async () => {
    await expect(
      service.put({ scope: EMcpServerScope.Personal, userId: USER_A, name: 'empty', spec: {} }),
    ).rejects.toBeInstanceOf(BadRequestException)
    expect(await servers()).toHaveLength(0)
  })

  it('rejects a stdio transport without a command and an http transport with a bad url', async () => {
    await expect(
      service.put({
        scope: EMcpServerScope.Personal,
        userId: USER_A,
        name: 'fs',
        spec: { transport: { kind: EMcpTransportKind.Stdio } },
      }),
    ).rejects.toBeInstanceOf(BadRequestException)
    await expect(
      service.put({
        scope: EMcpServerScope.Personal,
        userId: USER_A,
        name: 'remote',
        spec: { transport: httpTransport({ url: 'ftp://nope' }) },
      }),
    ).rejects.toBeInstanceOf(BadRequestException)
    await expect(
      service.put({
        scope: EMcpServerScope.Personal,
        userId: USER_A,
        name: 'remote',
        spec: { transport: httpTransport({ url: 'not a url' }) },
      }),
    ).rejects.toBeInstanceOf(BadRequestException)
  })

  it('rejects transport record values that are not strings', async () => {
    const spec = {
      transport: { kind: 'stdio', command: 'npx', env: { LEVEL: 3 } },
    } as unknown as McpSpecDraft

    await expect(
      service.put({ scope: EMcpServerScope.Personal, userId: USER_A, name: 'fs', spec }),
    ).rejects.toBeInstanceOf(BadRequestException)
  })

  it('rejects names outside the pattern', async () => {
    await expect(
      service.put({
        scope: EMcpServerScope.Personal,
        userId: USER_A,
        name: 'has spaces',
        spec: { transport: stdioTransport() },
      }),
    ).rejects.toBeInstanceOf(BadRequestException)
    await expect(
      service.put({
        scope: EMcpServerScope.Personal,
        userId: USER_A,
        name: 'dots.not-ok',
        spec: { transport: stdioTransport() },
      }),
    ).rejects.toBeInstanceOf(BadRequestException)
    await expect(
      service.remove({ scope: EMcpServerScope.Personal, userId: USER_A, name: 'bad name' }),
    ).rejects.toBeInstanceOf(BadRequestException)
    await service.put({
      scope: EMcpServerScope.Personal,
      userId: USER_A,
      name: 'ok_Name-9',
      spec: { transport: stdioTransport() },
    })
    expect(await servers()).toHaveLength(1)
  })

  it('strips keys the harness spec would reject', async () => {
    await service.put({
      scope: EMcpServerScope.Personal,
      userId: USER_A,
      name: 'fs',
      spec: { transport: stdioTransport({ url: 'https://stray.example.com' }) },
    })

    const listed = await service.list({ scope: EMcpServerScope.Personal, userId: USER_A })
    expect<unknown>(listed[0]?.transport).toEqual({
      kind: 'stdio',
      command: 'npx',
      args: ['-y', 'some-server'],
    })
    expect(JSON.stringify(listed[0])).not.toContain('stray.example.com')
  })

  it('put upserts an existing name', async () => {
    await service.put({
      scope: EMcpServerScope.Personal,
      userId: USER_A,
      name: 'fs',
      spec: { transport: stdioTransport() },
    })
    const sealedBefore = (await servers())[0]?.sealedSpec

    await service.put({
      scope: EMcpServerScope.Personal,
      userId: USER_A,
      name: 'fs',
      spec: { disabled: true },
    })

    const rows = await servers()
    expect(rows).toHaveLength(1)
    expect(rows[0]?.sealedSpec).not.toBe(sealedBefore)
    const listed = await service.list({ scope: EMcpServerScope.Personal, userId: USER_A })
    expect(listed[0]).toMatchObject({ name: 'fs', disabled: true })
    expect(listed[0]).not.toHaveProperty('transport')
  })

  it('scopes every operation to the owning user', async () => {
    await service.put({
      scope: EMcpServerScope.Personal,
      userId: USER_A,
      name: 'fs',
      spec: { transport: stdioTransport() },
    })

    expect(await service.list({ scope: EMcpServerScope.Personal, userId: USER_B })).toEqual([])

    await service.put({
      scope: EMcpServerScope.Personal,
      userId: USER_B,
      name: 'fs',
      spec: { transport: httpTransport() },
    })
    await service.remove({ scope: EMcpServerScope.Personal, userId: USER_A, name: 'fs' })
    await service.remove({ scope: EMcpServerScope.Personal, userId: USER_A, name: 'never-existed' })

    expect(await servers()).toHaveLength(1)
    expect(
      (await service.list({ scope: EMcpServerScope.Personal, userId: USER_B }))[0]?.transport,
    ).toMatchObject({
      kind: 'http',
    })
  })
  it('list carries the icon of the http url host and of the host a stdio server reported', async () => {
    const wanted: string[][] = []
    const icon = { light: 'https://api.test/v1/mcp-icons/a.png' }
    service = mcpServersServiceOf(
      new SecretCipherService(new EnvService({ SECRETS_ENCRYPTION_KEY: HEX_KEY })),
      {
        iconsOfHosts: async (hosts) => {
          wanted.push([...hosts])
          return new Map([
            ['mcp.example.com', icon],
            ['stdio.example.com', icon],
          ])
        },
      },
    )
    await service.put({
      scope: EMcpServerScope.Personal,
      userId: USER_A,
      name: 'remote',
      spec: { transport: httpTransport() },
    })
    await service.put({
      scope: EMcpServerScope.Personal,
      userId: USER_A,
      name: 'local',
      spec: { transport: stdioTransport() },
    })
    await db.execute(
      db.raw
        .sql`UPDATE "McpServer" SET "iconHost" = ${'stdio.example.com'} WHERE "name" = ${'local'}`
        .affectedCount()
        .build(),
    )

    const listed = await service.list({ scope: EMcpServerScope.Personal, userId: USER_A })

    expect(listed.map((server) => [server.name, server.icon])).toEqual([
      ['local', icon],
      ['remote', icon],
    ])
    expect(wanted).toHaveLength(1)
  })

  it('list leaves icon off a server with no known host', async () => {
    await service.put({
      scope: EMcpServerScope.Personal,
      userId: USER_A,
      name: 'local',
      spec: { transport: stdioTransport() },
    })
    const [server] = await service.list({ scope: EMcpServerScope.Personal, userId: USER_A })
    expect(server?.icon).toBeUndefined()
  })
})
