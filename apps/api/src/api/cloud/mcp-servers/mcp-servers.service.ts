import { EConfigLayer, type LayerItems } from '@dltech/atlas-core'
import { iconHostOf } from '@dltech/atlas-plugin-mcp/core'
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common'
import { db, type Row } from '@dltech/atlas-db'
import { EMcpServerScope, type McpServerLayers } from '@dltech/atlas-wire'
import { MCP_ICONS, type McpIconService } from '../../../agent'
import { MCP_SERVER_COLUMNS } from '../../../_lib/mcp-server-columns'
import { EMcpServerMove, moveMcpServer, type McpServerOwner } from '../../../_lib/mcp-server-move'
import { SecretCipherService } from '../../../_lib/crypto/secret-cipher.service'
import { PERSONAL_LAYER_OWNER } from '../../../_lib/config-layers/layer-owner'
import { layeredItemsOf } from '../layers/layered-items'
import { GroupsService } from '../project-groups/project-groups.service'
import { ProjectsService } from '../projects/projects.service'
import { openMcpServer, sealMcpSpec } from './mcp-sealed'
import { putCloudServer } from './mcp-servers-put'
import type {
  McpServerDto,
  McpServerIconDto,
  McpSpec,
  McpSpecDraft,
  McpTransport,
} from './mcp-servers.types'
import { EMcpTransportKind } from './mcp-servers.types'

export type McpServerIcons = Pick<McpIconService, 'iconsOfHosts'>

const NAME_PATTERN = /^[a-zA-Z0-9_-]+$/

const GROUP_MISSING = 'scope=group requires a groupId'

const PROJECT_MISSING = 'scope=project requires a projectId'

const ID_PREFIX: Readonly<Record<EMcpServerScope, 'mcp_' | 'gmcp_' | 'pmcp_'>> = {
  [EMcpServerScope.Personal]: 'mcp_',
  [EMcpServerScope.Group]: 'gmcp_',
  [EMcpServerScope.Project]: 'pmcp_',
}

type Scope = {
  scope: EMcpServerScope
  projectId?: string | undefined
  groupId?: string | undefined
}

type Placement = {
  group: { id: string; name: string } | null
  project: { id: string; name: string } | null
}

export function assertValidName(name: string): void {
  if (!NAME_PATTERN.test(name)) {
    throw new BadRequestException(
      'a server name holds only letters, digits, underscores and hyphens',
    )
  }
}

function isStringRecord(value: unknown): value is Record<string, string> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  return Object.values(value).every((entry) => typeof entry === 'string')
}

function toTransport(dto: McpSpecDraft['transport']): McpTransport {
  if (!dto) throw new BadRequestException('transport must be an object')
  if (dto.kind === EMcpTransportKind.Stdio) {
    if (typeof dto.command !== 'string' || dto.command.length === 0) {
      throw new BadRequestException('a stdio server needs a command to spawn')
    }
    if (dto.env !== undefined && !isStringRecord(dto.env)) {
      throw new BadRequestException('stdio env values must be strings')
    }
    return {
      kind: EMcpTransportKind.Stdio,
      command: dto.command,
      ...(dto.args === undefined ? {} : { args: dto.args }),
      ...(dto.env === undefined ? {} : { env: dto.env }),
    }
  }
  if (dto.kind === EMcpTransportKind.Http) {
    const url = parseHttpUrl(dto.url)
    if (dto.headers !== undefined && !isStringRecord(dto.headers)) {
      throw new BadRequestException('http header values must be strings')
    }
    return {
      kind: EMcpTransportKind.Http,
      url,
      ...(dto.headers === undefined ? {} : { headers: dto.headers }),
    }
  }
  throw new BadRequestException("transport kind must be 'stdio' or 'http'")
}

function parseHttpUrl(url: string | undefined): string {
  if (typeof url !== 'string') {
    throw new BadRequestException('an http server needs a url')
  }
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new BadRequestException('an http server url must be a valid URL')
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new BadRequestException('an http server url must start with http:// or https://')
  }
  return url
}

export function toMcpSpec(draft: McpSpecDraft & { name: string }): McpSpec {
  assertValidName(draft.name)
  const transport = draft.transport === undefined ? undefined : toTransport(draft.transport)
  if (transport === undefined && draft.disabled !== true) {
    throw new BadRequestException('a server that is not disabled needs a transport')
  }
  return {
    name: draft.name,
    ...(transport === undefined ? {} : { transport }),
    ...(draft.disabled === undefined ? {} : { disabled: draft.disabled }),
    ...(draft.proxy === undefined ? {} : { proxy: draft.proxy }),
  }
}

@Injectable()
export class McpServersService {
  constructor(
    private readonly cipher: SecretCipherService,
    private readonly projects: ProjectsService,
    private readonly groups: GroupsService,
    @Optional()
    @Inject(MCP_ICONS)
    private readonly icons: McpServerIcons | null = null,
  ) {}

  async list(args: Scope & { userId: string }): Promise<McpServerDto[]> {
    return await this.rowsOf({ owner: await this.ownerOf(args) })
  }

  async put(args: Scope & { userId: string; name: string; spec: McpSpecDraft }): Promise<void> {
    const owner = await this.ownerOf(args)
    const sealedSpec = sealMcpSpec({ cipher: this.cipher, name: args.name, spec: args.spec })
    await putCloudServer({
      cipher: this.cipher,
      scope: owner,
      idPrefix: ID_PREFIX[args.scope],
      name: args.name,
      sealedSpec,
    })
  }

  async remove(args: Scope & { userId: string; name: string }): Promise<void> {
    assertValidName(args.name)
    await db.orm.public.McpServer.where({
      ...(await this.ownerOf(args)),
      name: args.name,
    }).deleteAndCount()
  }

  async move(args: { userId: string; from: Scope; to: Scope; name: string }): Promise<void> {
    assertValidName(args.name)
    const outcome = await moveMcpServer({
      db,
      from: await this.ownerOf({ ...args.from, userId: args.userId }),
      to: await this.ownerOf({ ...args.to, userId: args.userId }),
      name: args.name,
    })
    if (outcome === EMcpServerMove.SameOwner) {
      throw new BadRequestException('the server is already in that layer')
    }
    if (outcome === EMcpServerMove.Missing) throw new NotFoundException('mcp server not found')
    if (outcome === EMcpServerMove.NameTaken) {
      throw new ConflictException('a server with that name already exists there')
    }
  }

  async layered(args: Scope & { userId: string }): Promise<McpServerLayers> {
    const placement = await this.placementOf(args)
    const layers: LayerItems<McpServerDto>[] = [
      {
        layer: EConfigLayer.Personal,
        items: await this.rowsOf({ owner: { userId: args.userId } }),
      },
    ]
    if (placement.group !== null) {
      layers.push({
        layer: EConfigLayer.Group,
        items: await this.rowsOf({ owner: { groupId: placement.group.id } }),
      })
    }
    if (placement.project !== null) {
      layers.push({
        layer: EConfigLayer.Project,
        items: await this.rowsOf({ owner: { projectId: placement.project.id } }),
      })
    }
    return {
      layers: layeredItemsOf({
        layers,
        ownerOf: (layer) => {
          if (layer === EConfigLayer.Personal) return PERSONAL_LAYER_OWNER
          if (layer === EConfigLayer.Group) {
            return placement.group === null
              ? { id: null, name: '' }
              : { id: placement.group.id, name: placement.group.name }
          }
          return placement.project === null
            ? { id: null, name: '' }
            : { id: placement.project.id, name: placement.project.name }
        },
      }),
    }
  }

  private async ownerOf(args: Scope & { userId: string }): Promise<McpServerOwner> {
    if (args.scope === EMcpServerScope.Personal) return { userId: args.userId }
    if (args.scope === EMcpServerScope.Group) {
      if (args.groupId === undefined) throw new BadRequestException(GROUP_MISSING)
      await this.groups.owned({ userId: args.userId, groupId: args.groupId })
      return { groupId: args.groupId }
    }
    if (args.projectId === undefined) throw new BadRequestException(PROJECT_MISSING)
    await this.projects.read({ userId: args.userId, projectId: args.projectId })
    return { projectId: args.projectId }
  }

  private async placementOf(args: Scope & { userId: string }): Promise<Placement> {
    if (args.scope === EMcpServerScope.Personal) return { group: null, project: null }
    if (args.scope === EMcpServerScope.Group) {
      if (args.groupId === undefined) throw new BadRequestException(GROUP_MISSING)
      const group = await this.groups.owned({ userId: args.userId, groupId: args.groupId })
      return { group: { id: group.id, name: group.name }, project: null }
    }
    if (args.projectId === undefined) throw new BadRequestException(PROJECT_MISSING)
    const project = await this.projects.read({ userId: args.userId, projectId: args.projectId })
    const group =
      project.groupId === null
        ? null
        : await db.orm.public.ProjectGroup.first({ id: project.groupId })
    return {
      group: group === null ? null : { id: group.id, name: group.name },
      project: { id: project.id, name: project.name },
    }
  }

  private async rowsOf(args: { owner: McpServerOwner }): Promise<McpServerDto[]> {
    const rows = await db.orm.public.McpServer.select(...MCP_SERVER_COLUMNS)
      .where(args.owner)
      .orderBy((row) => row.name.asc())
      .all()
    const servers = rows.map((row) => ({ row, dto: this.toServerDto(row) }))
    const hostOf = (server: (typeof servers)[number]): string | undefined =>
      server.row.iconHost ??
      iconHostOf({
        url:
          server.dto.transport?.kind === EMcpTransportKind.Http
            ? server.dto.transport.url
            : undefined,
      })
    const hosts = servers.flatMap((server) => hostOf(server) ?? [])
    const icons =
      hosts.length === 0 || this.icons === null
        ? new Map<string, McpServerIconDto>()
        : await this.icons.iconsOfHosts(hosts, { ownerKey: Object.values(args.owner).join(':') })
    return servers.map((server) => {
      const host = hostOf(server)
      const icon = host === undefined ? undefined : icons.get(host)
      return icon === undefined ? server.dto : { ...server.dto, icon }
    })
  }

  private toServerDto(row: Pick<Row<'McpServer'>, 'sealedSpec' | 'updatedAt'>): McpServerDto {
    if (row.sealedSpec === null) throw new Error('a cloud server row holds a sealed spec')
    return openMcpServer({
      cipher: this.cipher,
      sealedSpec: row.sealedSpec,
      updatedAt: row.updatedAt,
    })
  }
}
