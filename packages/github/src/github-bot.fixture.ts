import { generateKeyPairSync } from 'node:crypto'

import { GithubAppClient } from './github-app-client'
import { GithubBot } from './github-bot'
import { GithubConfig } from './github-config'

const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
})

const HOUR_MS = 60 * 60 * 1_000
const USER_TOKEN = 'user-token'

export type FakeBotRepo = { installation: number | null; push: boolean }

export function fakeBotGithub() {
  const original = globalThis.fetch
  const calls: string[] = []
  const mints: { installationId: string; repositories: string[] }[] = []
  const expiries = new Map<string, number>()
  const state = {
    repos: { 'acme/widgets': { installation: 11, push: true } } as Record<string, FakeBotRepo>,
    permissions: { contents: 'write', pull_requests: 'write' } as Record<string, string>,
    userToken: USER_TOKEN,
    outage: false,
  }

  globalThis.fetch = (async (target: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = new URL(
      typeof target === 'string' ? target : target instanceof URL ? target.href : target.url,
    )
    if (url.hostname !== 'api.github.com') return original(target, init)
    const path = decodeURIComponent(url.pathname)
    calls.push(`${init?.method ?? 'GET'} ${path}`)
    if (state.outage) return Response.json({}, { status: 502 })
    const bearer = new Headers(init?.headers).get('authorization')?.replace('Bearer ', '')

    const installation = path.match(/^\/repos\/(.+)\/installation$/)
    if (installation !== null) {
      const id = state.repos[installation[1] ?? '']?.installation ?? null
      return id === null
        ? Response.json({}, { status: 404 })
        : Response.json({ id, permissions: state.permissions })
    }
    const minted = path.match(/^\/app\/installations\/(\d+)\/access_tokens$/)
    if (minted !== null) {
      const body = JSON.parse(String(init?.body ?? '{}')) as { repositories?: string[] }
      mints.push({ installationId: minted[1] ?? '', repositories: body.repositories ?? [] })
      const expiresAt = Date.now() + HOUR_MS
      expiries.set(`inst-${mints.length}`, expiresAt)
      return Response.json({
        token: `inst-${mints.length}`,
        expires_at: new Date(expiresAt).toISOString(),
        permissions: state.permissions,
      })
    }
    const repo = path.match(/^\/repos\/([^/]+\/[^/]+)$/)
    if (repo !== null && bearer === state.userToken) {
      const found = state.repos[repo[1] ?? '']
      return found === undefined
        ? Response.json({}, { status: 404 })
        : Response.json({ permissions: { push: found.push } })
    }
    if (path === '/app') return Response.json({ slug: 'atlas-by-dl' })
    if (path === '/users/atlas-by-dl[bot]') return Response.json({ id: 302646805 })
    return Response.json({}, { status: 404 })
  }) as typeof fetch

  const botWith = (config: GithubConfig): GithubBot => new GithubBot(new GithubAppClient(config))

  return Object.assign(state, {
    calls,
    mints,
    expiries,
    bot: botWith(new GithubConfig({ appId: '4242', appPrivateKey: privateKey })),
    unconfigured: botWith(new GithubConfig({})),
    restore: () => {
      globalThis.fetch = original
    },
  })
}

export type FakeBotGithub = ReturnType<typeof fakeBotGithub>
