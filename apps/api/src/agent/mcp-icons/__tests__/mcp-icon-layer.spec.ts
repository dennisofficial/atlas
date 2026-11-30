import { EDefinitionOrigin } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'

import { MCP_SERVER_COLUMNS } from '../../../_lib/mcp-server-columns'
import { imageResponse, pngOf } from './icon-fixtures'
import { OWNER, request, useIconRig } from './icon-rig'

const ICON = 'https://mcp.linear.app/icon.png'

const LAYERED_OWNER = { ...OWNER, projectId: 'proj-1', groupId: 'grp-1' }

describe('McpIconService iconHost layer', () => {
  const rig = useIconRig()
  const { database, serviceOf } = rig

  const hostsByLayer = async () => {
    const rows = await database()
      .db.orm.public.McpServer.select(...MCP_SERVER_COLUMNS)
      .all()
    return Object.fromEntries(rows.map((row) => [row.id, row.iconHost]))
  }

  const seedLayers = async () => {
    const { orm } = database().db
    await orm.public.ProjectGroup.create({ id: 'grp-1', userId: OWNER.userId, name: 'Group' })
    await orm.public.Project.create({
      id: 'proj-1',
      name: 'proj-1',
      repo: 'o/r',
      ownerUserId: OWNER.userId,
      createdById: OWNER.userId,
      groupId: 'grp-1',
    })
    const servers = orm.public.McpServer.select(...MCP_SERVER_COLUMNS)
    await servers.create({ id: 'srv-group', name: 'linear', sealedSpec: 's', groupId: 'grp-1' })
    await servers.create({
      id: 'srv-project',
      name: 'linear',
      sealedSpec: 's',
      projectId: 'proj-1',
    })
  }

  const resolveAt = async (layer: EDefinitionOrigin | undefined) => {
    const { service } = serviceOf({
      routes: { [ICON]: imageResponse(pngOf(64)) },
    })
    await service.resolve(
      request({
        owner: LAYERED_OWNER,
        layer,
        serverInfo: { icons: [{ src: ICON }] },
      }),
    )
    return await hostsByLayer()
  }

  it('writes the host only on the project row for a project server', async () => {
    await seedLayers()
    expect(await resolveAt(EDefinitionOrigin.Project)).toEqual({
      'srv-linear': null,
      'srv-group': null,
      'srv-project': 'mcp.linear.app',
    })
  })

  it('writes the host only on the group row for a group server', async () => {
    await seedLayers()
    expect(await resolveAt(EDefinitionOrigin.Group)).toEqual({
      'srv-linear': null,
      'srv-group': 'mcp.linear.app',
      'srv-project': null,
    })
  })

  it('writes the host only on the user row for a user server', async () => {
    await seedLayers()
    expect(await resolveAt(EDefinitionOrigin.User)).toEqual({
      'srv-linear': 'mcp.linear.app',
      'srv-group': null,
      'srv-project': null,
    })
  })

  it('writes no host when the request names no layer', async () => {
    await seedLayers()
    expect(await resolveAt(undefined)).toEqual({
      'srv-linear': null,
      'srv-group': null,
      'srv-project': null,
    })
  })
})
