import { createSign } from 'node:crypto'
import { EGithubCallSource } from './github-call-log'
import { GithubConfig } from './github-config'
import { githubFetch } from './github-fetch'
import { rateLimitOfResponse } from './github-rate-limit'
import { normalizedPrRepo } from '@dltech/atlas-core'

const GITHUB_API = 'https://api.github.com'
const PAGE_SIZE = 100
const MAX_PAGES = 50
const REQUEST_TIMEOUT_MS = 15_000
const JWT_BACKDATE_SECONDS = 60
const JWT_LIFETIME_SECONDS = 540

export type GithubAppInstallationSummary = {
  installationId: bigint
  accountLogin: string
  accountType: string
  suspendedAt: Date | null
}

export type GithubAppPermissions = Readonly<Record<string, string>>

export type GithubAppRepoInstallation = {
  installationId: bigint
  permissions: GithubAppPermissions
}

export type GithubAppToken = {
  token: string
  expiresAt: number
  permissions: GithubAppPermissions
}

type InstallationListItem = {
  id: number
  account: { login: string; type: string } | null
  suspended_at: string | null
}

const base64Url = (value: Buffer | string): string => Buffer.from(value).toString('base64url')

export class GithubAppRequestError extends Error {
  readonly status: number
  readonly rateLimited: boolean

  constructor(args: { status: number; rateLimited: boolean; message: string }) {
    super(args.message)
    this.name = 'GithubAppRequestError'
    this.status = args.status
    this.rateLimited = args.rateLimited
  }
}

export class GithubAppClient {
  constructor(private readonly config: GithubConfig) {}

  isConfigured(): boolean {
    const appId = this.config.values.appId
    const key = this.config.values.appPrivateKey
    return appId !== undefined && appId.length > 0 && key !== undefined && key.length > 0
  }

  signJwt(args: { nowSeconds?: number } = {}): string {
    const appId = this.config.values.appId
    const key = this.config.values.appPrivateKey
    if (appId === undefined || key === undefined) throw new Error('github app is not configured')
    const now = args.nowSeconds ?? Math.floor(Date.now() / 1_000)
    const unsigned = [
      base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' })),
      base64Url(
        JSON.stringify({
          iat: now - JWT_BACKDATE_SECONDS,
          exp: now + JWT_LIFETIME_SECONDS,
          iss: appId,
        }),
      ),
    ].join('.')
    const signature = createSign('RSA-SHA256').update(unsigned).sign(key.replace(/\\n/g, '\n'))
    return `${unsigned}.${base64Url(signature)}`
  }

  async listInstallations(): Promise<GithubAppInstallationSummary[]> {
    const jwt = this.signJwt()
    const items = await this.paginate<InstallationListItem>({
      path: '/app/installations',
      token: jwt,
      pick: (body) => body as InstallationListItem[],
    })
    return items.map((item) => ({
      installationId: BigInt(item.id),
      accountLogin: item.account?.login ?? '',
      accountType: item.account?.type ?? '',
      suspendedAt: item.suspended_at === null ? null : new Date(item.suspended_at),
    }))
  }

  async mintInstallationToken(args: {
    installationId: bigint
    repositoryIds?: readonly number[] | undefined
    permissions?: GithubAppPermissions | undefined
  }): Promise<GithubAppToken> {
    const narrowed = {
      ...(args.repositoryIds === undefined ? {} : { repository_ids: args.repositoryIds }),
      ...(args.permissions === undefined ? {} : { permissions: args.permissions }),
    }
    const response = await this.request({
      method: 'POST',
      path: `/app/installations/${args.installationId}/access_tokens`,
      token: this.signJwt(),
      ...(Object.keys(narrowed).length === 0 ? {} : { body: narrowed }),
    })
    const body = (await response.json()) as {
      token: string
      expires_at: string
      permissions?: GithubAppPermissions
    }
    return {
      token: body.token,
      expiresAt: new Date(body.expires_at).getTime(),
      permissions: body.permissions ?? {},
    }
  }

  async revokeInstallationToken(args: { token: string }): Promise<void> {
    await this.request({
      method: 'DELETE',
      path: '/installation/token',
      token: args.token,
      source: EGithubCallSource.TokenRevoke,
      expected: [401],
    })
  }

  async repoInstallation(args: { repo: string }): Promise<GithubAppRepoInstallation | null> {
    const response = await this.request({
      method: 'GET',
      path: `/repos/${args.repo}/installation`,
      token: this.signJwt(),
      expected: [404],
    })
    if (response.status === 404) return null
    const body = (await response.json()) as { id: number; permissions?: GithubAppPermissions }
    return { installationId: BigInt(body.id), permissions: body.permissions ?? {} }
  }

  async slug(): Promise<string> {
    const response = await this.request({ method: 'GET', path: '/app', token: this.signJwt() })
    const body = (await response.json()) as { slug: string }
    return body.slug
  }

  async userId(args: { login: string; token: string }): Promise<number> {
    const response = await this.request({
      method: 'GET',
      path: `/users/${encodeURIComponent(args.login)}`,
      token: args.token,
    })
    const body = (await response.json()) as { id: number }
    return body.id
  }

  async installationRepos(args: { installationId: bigint }): Promise<string[]> {
    const { token } = await this.mintInstallationToken({
      installationId: args.installationId,
    })
    const repos = await this.paginate<{ full_name: string }>({
      path: '/installation/repositories',
      token,
      pick: (body) => (body as { repositories: Array<{ full_name: string }> }).repositories,
    })
    return repos.map((repo) => normalizedPrRepo(repo.full_name))
  }

  private async paginate<T>(args: {
    path: string
    token: string
    pick: (body: unknown) => T[]
  }): Promise<T[]> {
    const all: T[] = []
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const response = await this.request({
        method: 'GET',
        path: `${args.path}?per_page=${PAGE_SIZE}&page=${page}`,
        token: args.token,
      })
      const items = args.pick(await response.json())
      all.push(...items)
      if (items.length < PAGE_SIZE) return all
    }
    throw new Error(`github pagination for ${args.path} exceeded ${MAX_PAGES} pages`)
  }

  private async request(args: {
    method: 'GET' | 'POST' | 'DELETE'
    path: string
    token: string
    source?: EGithubCallSource | undefined
    body?: unknown
    expected?: readonly number[]
  }): Promise<Response> {
    const response = await githubFetch({
      source: args.source ?? EGithubCallSource.AppSync,
      url: `${GITHUB_API}${args.path}`,
      init: {
        method: args.method,
        headers: {
          authorization: `Bearer ${args.token}`,
          accept: 'application/vnd.github+json',
          'x-github-api-version': '2022-11-28',
        },
        ...(args.body === undefined ? {} : { body: JSON.stringify(args.body) }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    })
    if (!response.ok && args.expected?.includes(response.status) !== true) {
      throw new GithubAppRequestError({
        status: response.status,
        rateLimited: (await rateLimitOfResponse(response)) !== null,
        message: `github answered ${response.status} for ${args.method} ${args.path.split('?')[0]}`,
      })
    }
    return response
  }
}
