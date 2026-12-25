import { countQueries, useTestDatabase } from '@dltech/atlas-db/testing'
import { EMcpServerScope } from '@dltech/atlas-wire/web'
import { describe, expect, it } from 'bun:test'

import { EMcpServerMove } from '../../../_lib/mcp-server-move'
import { mcpConfigClientOf } from '../cloud-config-mcp'
import { cipher, seedGroup, seedOwner } from './config-reader.fixture'

const testDb = useTestDatabase()

const DROPPED_COLUMNS = /\b(source|repoUrl|lastSeenAt)\b/

const clientOver = async () => {
  const { db } = testDb()
  await seedOwner(db)
  await seedGroup(db)
  return mcpConfigClientOf({ db, cipher, projectId: 'proj-1', userId: 'user-1' })
}

const stdio = (command: string) => ({ kind: 'stdio' as const, command })

describe('mcpConfigClientOf', () => {
  it('lists, reads, upserts and removes servers in both scopes', async () => {
    const client = await clientOver()

    await client.putMcpServer({ name: 'docs', transport: stdio('one'), disabled: false })
    await client.putMcpServer({ name: 'docs', transport: stdio('two'), disabled: true })
    await client.putMcpServer(
      { name: 'shared', transport: stdio('three'), disabled: false },
      EMcpServerScope.Group,
    )

    expect(await client.listMcpServers()).toEqual([
      { name: 'docs', transport: stdio('two'), disabled: true, proxy: false },
    ])
    expect(await client.readMcpServer('shared', EMcpServerScope.Group)).toEqual({
      name: 'shared',
      transport: stdio('three'),
      disabled: false,
      proxy: false,
    })
    expect(await client.readMcpServer('missing')).toBeNull()
    expect(await client.removeMcpServer('docs')).toBe(true)
    expect(await client.removeMcpServer('docs')).toBe(false)
  })

  it('keeps the personal servers apart from the group servers', async () => {
    const client = await clientOver()
    const shared = { name: 'shared', transport: stdio('group'), disabled: false }
    const own = { name: 'own', transport: stdio('personal'), disabled: false }
    await client.putMcpServer(shared, EMcpServerScope.Group)

    expect(await client.listMcpServers(EMcpServerScope.Personal)).toEqual([])
    await client.putMcpServer(own, EMcpServerScope.Personal)
    expect(await client.listMcpServers(EMcpServerScope.Personal)).toEqual([
      { ...own, proxy: false },
    ])
    expect(await client.removeMcpServer('shared', EMcpServerScope.Personal)).toBe(false)
    expect(await client.listMcpServers(EMcpServerScope.Group)).toEqual([
      { ...shared, proxy: false },
    ])
  })

  it('moves a server between the project, its group and the personal scope', async () => {
    const client = await clientOver()
    const docs = { name: 'docs', transport: stdio('one'), disabled: false }
    const { Group, Personal, Project } = EMcpServerScope
    await client.putMcpServer(docs)

    expect(await client.moveMcpServer({ name: 'docs', from: Project, to: Group })).toBe(
      EMcpServerMove.Moved,
    )
    expect(await client.moveMcpServer({ name: 'docs', from: Group, to: Personal })).toBe(
      EMcpServerMove.Moved,
    )
    expect(await client.listMcpServers()).toEqual([])
    expect(await client.listMcpServers(Group)).toEqual([])
    expect(await client.listMcpServers(Personal)).toEqual([{ ...docs, proxy: false }])

    await client.putMcpServer(docs)
    expect(await client.moveMcpServer({ name: 'docs', from: Project, to: Personal })).toBe(
      EMcpServerMove.NameTaken,
    )
  })

  it('never names the dropped repo columns in any statement', async () => {
    const client = await clientOver()
    const counter = countQueries()

    await client.putMcpServer({ name: 'docs', transport: stdio('one'), disabled: false })
    await client.putMcpServer({ name: 'docs', transport: stdio('two'), disabled: false })
    await client.listMcpServers()
    await client.readMcpServer('docs')
    await client.removeMcpServer('docs')
    const mcpStatements = counter.stop().filter((text) => text.includes('"McpServer"'))

    expect(mcpStatements.length).toBeGreaterThan(0)
    expect(mcpStatements.filter((text) => DROPPED_COLUMNS.test(text))).toEqual([])
  })
})
