import {
  EGrantRowStatus,
  McpOauthClock,
  McpOauthConfig,
  McpOauthFetcher,
  McpOauthStore,
} from './mcp-oauth.types'
import type { AttemptFence, ServerGrantRow } from './mcp-oauth.types'

const grantKey = (row: Pick<ServerGrantRow, 'userId' | 'groupId' | 'projectId'>): string =>
  row.userId ?? row.groupId ?? row.projectId ?? ''

export class FakeMcpStore implements McpOauthStore {
  readonly servers = new Map<string, ServerGrantRow>()
  readonly projectOwners = new Map<string, string>()
  readonly groupOwners = new Map<string, string>()

  async findServer(args: { id: string }) {
    const row = this.servers.get(args.id)
    return row === undefined ? null : { ...row }
  }

  async listServers(args: {
    userId?: string | undefined
    groupId?: string | undefined
    projectId?: string | undefined
  }) {
    const scopeKey = args.projectId ?? args.groupId ?? args.userId ?? ''
    return [...this.servers.values()]
      .filter((row) => grantKey(row) === scopeKey)
      .sort((left, right) => left.name.localeCompare(right.name))
      .map((row) => ({ ...row }))
  }

  async findByName(args: {
    userId?: string | undefined
    groupId?: string | undefined
    projectId?: string | undefined
    name: string
  }) {
    const scopeKey = args.projectId ?? args.groupId ?? args.userId ?? ''
    const row = [...this.servers.values()].find(
      (entry) => grantKey(entry) === scopeKey && entry.name === args.name,
    )
    return row === undefined ? null : { ...row }
  }

  async projectOwner(args: { projectId: string }) {
    return this.projectOwners.get(args.projectId) ?? null
  }

  async groupOwner(args: { groupId: string }) {
    return this.groupOwners.get(args.groupId) ?? null
  }

  async writeGrant(args: { id: string; serverUrl: string; sealed: string }) {
    const row = this.servers.get(args.id)
    if (row === undefined) return
    Object.assign(row, {
      oauthServerUrl: args.serverUrl,
      oauthSealed: args.sealed,
      oauthStatus: EGrantRowStatus.Active,
      oauthGeneration: row.oauthGeneration + 1,
      oauthRefreshAttempt: null,
      oauthRefreshStartedAt: null,
      oauthUpdatedAt: new Date(0),
    })
  }

  private fenced(fence: AttemptFence): ServerGrantRow | undefined {
    const row = this.servers.get(fence.id)
    return row?.oauthGeneration === fence.generation && row.oauthRefreshAttempt === fence.attemptId
      ? row
      : undefined
  }

  async claim(args: { id: string; generation: number; attemptId: string; startedAt: Date }) {
    const row = this.servers.get(args.id)
    if (row === undefined || row.oauthGeneration !== args.generation) return false
    if (row.oauthStatus !== EGrantRowStatus.Active) return false
    row.oauthRefreshAttempt = args.attemptId
    row.oauthRefreshStartedAt = args.startedAt
    return true
  }

  async complete(args: AttemptFence & { sealed: string }) {
    const row = this.fenced(args)
    if (row === undefined) return false
    Object.assign(row, {
      oauthSealed: args.sealed,
      oauthGeneration: row.oauthGeneration + 1,
      oauthRefreshAttempt: null,
      oauthRefreshStartedAt: null,
    })
    return true
  }

  async release(args: AttemptFence) {
    const row = this.fenced(args)
    if (row === undefined) return false
    Object.assign(row, { oauthRefreshAttempt: null, oauthRefreshStartedAt: null })
    return true
  }

  async reject(args: AttemptFence) {
    const row = this.fenced(args)
    if (row === undefined) return false
    Object.assign(row, {
      oauthStatus: EGrantRowStatus.Expired,
      oauthRefreshAttempt: null,
      oauthRefreshStartedAt: null,
    })
    return true
  }

  async clearGrant(args: { id: string }) {
    const row = this.servers.get(args.id)
    if (row === undefined) return
    Object.assign(row, {
      oauthServerUrl: null,
      oauthSealed: null,
      oauthStatus: null,
      oauthRefreshAttempt: null,
      oauthRefreshStartedAt: null,
      oauthUpdatedAt: null,
    })
  }
}

export class FakeMcpClock implements McpOauthClock {
  constructor(public current: number) {}
  now() {
    return this.current
  }
}

export const TEST_REDIRECT_URI = 'https://api.test/mcp-oauth/callback'

export const TEST_CONFIG: McpOauthConfig = {
  allowLocalTargets: false,
  resolveHost: async () => ['93.184.216.34'],
}

type Handler = (request: {
  url: string
  init: RequestInit | undefined
}) => Response | Promise<Response>

export class FakeMcpFetcher implements McpOauthFetcher {
  readonly calls: { url: string; init: RequestInit | undefined }[] = []
  readonly handlers = new Map<string, Handler>()

  on(url: string, handler: Handler) {
    this.handlers.set(url, handler)
  }

  async fetch(input: string, init?: RequestInit) {
    this.calls.push({ url: input, init })
    const handler = this.handlers.get(input)
    if (handler === undefined) return new Response('not found', { status: 404 })
    return handler({ url: input, init })
  }

  callsTo(url: string) {
    return this.calls.filter((call) => call.url === url)
  }
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

export const SERVER = 'https://mcp.example.com/mcp'
export const AUTH = 'https://auth.example.com'

export const installIssuer = (fetcher: FakeMcpFetcher, extra: { registration?: boolean } = {}) => {
  const registration = extra.registration ?? true
  fetcher.on(
    SERVER,
    () =>
      new Response('', {
        status: 401,
        headers: {
          'www-authenticate': `Bearer resource_metadata="https://mcp.example.com/.well-known/oauth-protected-resource/mcp", scope="read"`,
        },
      }),
  )
  fetcher.on('https://mcp.example.com/.well-known/oauth-protected-resource/mcp', () =>
    json({ authorization_servers: [AUTH] }),
  )
  fetcher.on(`${AUTH}/.well-known/oauth-authorization-server`, () =>
    json({
      authorization_endpoint: `${AUTH}/authorize`,
      token_endpoint: `${AUTH}/token`,
      ...(registration ? { registration_endpoint: `${AUTH}/register` } : {}),
      token_endpoint_auth_methods_supported: ['none'],
    }),
  )
  fetcher.on(`${AUTH}/register`, () => json({ client_id: 'client-1' }, 201))
}
