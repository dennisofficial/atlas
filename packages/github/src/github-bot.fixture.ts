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

export type FakeBotRepo = {
  id: number
  installation: number | null
  push: boolean
  movedTo?: string | undefined
}

export type FakeBotMint = {
  installationId: string
  repositories?: string[] | undefined
  repositoryIds?: number[] | undefined
  permissions?: Record<string, string> | undefined
}

export type FakeBotFailure = {
  status: number
  headers?: Record<string, string> | undefined
  message?: string | undefined
  times?: number | undefined
}

export type FakeBotFailures = {
  proof?: FakeBotFailure | undefined
  proofOf?: Record<string, FakeBotFailure> | undefined
  installation?: FakeBotFailure | undefined
  mint?: FakeBotFailure | undefined
  revoke?: FakeBotFailure | undefined
}

export type FakeBotStep = 'proof' | 'mint'

const failed = (failure: FakeBotFailure): Response =>
  Response.json(failure.message === undefined ? {} : { message: failure.message }, {
    status: failure.status,
    ...(failure.headers === undefined ? {} : { headers: failure.headers }),
  })

export function fakeBotGithub() {
  const original = globalThis.fetch
  const calls: string[] = []
  const mints: FakeBotMint[] = []
  const expiries = new Map<string, number>()
  const revoked: string[] = []
  const gates = new Map<FakeBotStep, Promise<void>>()
  const passGate = async (step: FakeBotStep): Promise<void> => {
    const gate = gates.get(step)
    gates.delete(step)
    await gate
  }
  const state = {
    repos: {
      'acme/widgets': { id: 1, installation: 11, push: true },
    } as Record<string, FakeBotRepo>,
    permissions: { contents: 'write', pull_requests: 'write' } as Record<string, string>,
    userToken: USER_TOKEN,
    outage: false,
    failures: {} as FakeBotFailures,
  }

  const followed = (asked: string): { fullName: string; repo: FakeBotRepo } | undefined => {
    const fullName = state.repos[asked]?.movedTo ?? asked
    const repo = state.repos[fullName]
    return repo === undefined ? undefined : { fullName, repo }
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

    if (path === '/installation/token') {
      const failure = state.failures.revoke
      if (failure !== undefined && (failure.times ?? 1) > 0) {
        if (failure.times !== undefined) failure.times -= 1
        return failed(failure)
      }
      revoked.push(bearer ?? '')
      return new Response(null, { status: 204 })
    }

    const installation = path.match(/^\/repos\/(.+)\/installation$/)
    if (installation !== null) {
      if (state.failures.installation !== undefined) return failed(state.failures.installation)
      const id = followed(installation[1] ?? '')?.repo.installation ?? null
      return id === null
        ? Response.json({}, { status: 404 })
        : Response.json({ id, permissions: state.permissions })
    }
    const minted = path.match(/^\/app\/installations\/(\d+)\/access_tokens$/)
    if (minted !== null) {
      if (state.failures.mint !== undefined) return failed(state.failures.mint)
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        repositories?: string[]
        repository_ids?: number[]
        permissions?: Record<string, string>
      }
      mints.push({
        installationId: minted[1] ?? '',
        ...(body.repositories === undefined ? {} : { repositories: body.repositories }),
        ...(body.repository_ids === undefined ? {} : { repositoryIds: body.repository_ids }),
        ...(body.permissions === undefined ? {} : { permissions: body.permissions }),
      })
      const expiresAt = Date.now() + HOUR_MS
      expiries.set(`inst-${mints.length}`, expiresAt)
      const token = `inst-${mints.length}`
      await passGate('mint')
      return Response.json({
        token,
        expires_at: new Date(expiresAt).toISOString(),
        permissions: state.permissions,
      })
    }
    const repo = path.match(/^\/repos\/([^/]+\/[^/]+)$/)
    if (repo !== null && bearer === state.userToken) {
      const failure = state.failures.proofOf?.[repo[1] ?? ''] ?? state.failures.proof
      const found = followed(repo[1] ?? '')
      const answer =
        failure !== undefined
          ? failed(failure)
          : found === undefined
            ? Response.json({}, { status: 404 })
            : Response.json({
                id: found.repo.id,
                full_name: found.fullName,
                permissions: { push: found.repo.push },
              })
      await passGate('proof')
      return answer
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
    revoked,
    hold: (step: FakeBotStep): (() => void) => {
      let release = (): void => {}
      gates.set(
        step,
        new Promise<void>((resolve) => {
          release = resolve
        }),
      )
      return () => release()
    },
    bot: botWith(new GithubConfig({ appId: '4242', appPrivateKey: privateKey })),
    unconfigured: botWith(new GithubConfig({})),
    restore: () => {
      globalThis.fetch = original
    },
  })
}

export type FakeBotGithub = ReturnType<typeof fakeBotGithub>
