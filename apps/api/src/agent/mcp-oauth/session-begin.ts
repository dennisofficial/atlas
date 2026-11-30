import { EReturnSurface, startLinkFor } from '@dltech/atlas-core'
import type { Db } from '@dltech/atlas-db'

import { MCP_SERVER_COLUMNS } from '../../_lib/mcp-server-columns'
import type { SecretCipher } from '@dltech/atlas-pods/config/secret-cipher'
import type { McpOauthBeginAnswer, McpOauthBeginRequest } from './begin-service'
import { sameServerUrl } from './seal'
import { serverUrlOf, type ServerUrlRow } from './server-url'

export type McpOauthSessionBeginRequest = {
  userId: string
  sessionId: string
  server: string
  surface: EReturnSurface
  port?: number | undefined
}

export type McpOauthSessionBeginAnswer =
  | { kind: 'redirect'; url: string }
  | { kind: 'connected' }
  | { kind: 'unsupported'; reason: string }

type SessionServerRow = ServerUrlRow & {
  id: string
  oauthStatus: string | null
  oauthSealed: string | null
  oauthRefusal: string | null
  oauthServerUrl: string | null
}

const unsupported = (reason: string): McpOauthSessionBeginAnswer => ({
  kind: 'unsupported',
  reason,
})

const returnSurfaceOf = (surface: EReturnSurface): McpOauthBeginRequest['surface'] =>
  surface === EReturnSurface.Ios || surface === EReturnSurface.Desktop ? surface : 'web'

const specUrlOf = (args: { cipher: SecretCipher; row: SessionServerRow }): string | undefined => {
  try {
    return serverUrlOf(args)
  } catch {
    return undefined
  }
}

const hasWorkingGrant = (args: { cipher: SecretCipher; row: SessionServerRow }): boolean =>
  args.row.oauthStatus === 'active' &&
  args.row.oauthSealed !== null &&
  args.row.oauthRefusal === null &&
  sameServerUrl(args.row.oauthServerUrl, specUrlOf(args))

const REASON_OF_CODE: Readonly<Record<string, string>> = {
  server: 'that server is not set up for you',
  project: 'you do not own that project',
  group: 'you do not own that group',
  source: 'sign-in is not available for this server',
  unsupported: 'sign-in is not available for this server',
}

const urlOf = (body: unknown): string | undefined => {
  const url = typeof body === 'object' && body !== null ? Reflect.get(body, 'url') : undefined
  return typeof url === 'string' && url.length > 0 ? url : undefined
}

const reasonOf = (body: unknown): string => {
  const reason = typeof body === 'object' && body !== null ? Reflect.get(body, 'reason') : undefined
  if (typeof reason !== 'string') return 'the sign-in could not start'
  return REASON_OF_CODE[reason] ?? reason
}

const serverOf = async (args: {
  db: Db
  userId: string
  projectId: string | null
  name: string
}): Promise<SessionServerRow | null> => {
  const servers = args.db.orm.public.McpServer.select(...MCP_SERVER_COLUMNS)
  const groupId =
    args.projectId === null
      ? null
      : ((await args.db.orm.public.Project.first({ id: args.projectId }))?.groupId ?? null)
  const project =
    args.projectId === null
      ? null
      : await servers.first({ projectId: args.projectId, name: args.name })
  if (project !== null) return project
  const group = groupId === null ? null : await servers.first({ groupId, name: args.name })
  if (group !== null) return group
  return await servers.first({ userId: args.userId, name: args.name })
}

export const beginForSession = async (args: {
  db: Db
  cipher: SecretCipher
  begin: (input: { userId: string; body: McpOauthBeginRequest }) => Promise<McpOauthBeginAnswer>
  request: McpOauthSessionBeginRequest
}): Promise<McpOauthSessionBeginAnswer> => {
  const { request } = args
  const session = await args.db.orm.public.Session.first({ id: request.sessionId })
  if (session === null || session === undefined || session.userId !== request.userId)
    return unsupported('this session is not yours')
  const row = await serverOf({
    db: args.db,
    userId: request.userId,
    projectId: session.projectId,
    name: request.server,
  })
  if (row === null) return unsupported(`${request.server} is not set up for this session`)
  if (hasWorkingGrant({ cipher: args.cipher, row })) return { kind: 'connected' }
  const answer = await args.begin({
    userId: request.userId,
    body: {
      serverId: row.id,
      surface: returnSurfaceOf(request.surface),
      screen: { kind: 'session', id: request.sessionId },
    },
  })
  const url = answer.status === 200 ? urlOf(answer.body) : undefined
  if (url === undefined) return unsupported(reasonOf(answer.body))
  return {
    kind: 'redirect',
    url: startLinkFor({ url, surface: request.surface, port: request.port }),
  }
}
