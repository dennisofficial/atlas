import { afterEach, beforeEach, describe, expect, it, setSystemTime } from 'bun:test'

import { EPublisher } from '@dltech/atlas-core'
import { fakeBotGithub, type FakeBotGithub } from '@dltech/atlas-github/testing'

import type { AgentHostConfig, WorkspaceConfig } from '../../config/agent-host-config'
import type { EnvSecretsSource } from '../../config/env-secrets'
import { githubTokenRefresher } from '../github-token-refresh'
import { publishingOf } from '../publishing'
import { ShellEnvCell } from '../shell-env'

const MINUTE = 60_000
const START = Date.parse('2027-01-01T00:00:00.000Z')

const workspaceOf = (overrides: Partial<WorkspaceConfig> = {}): WorkspaceConfig => ({
  remoteUrl: 'https://github.com/acme/widgets.git',
  baseBranch: null,
  additionalRepos: [],
  setupScript: '',
  ...overrides,
})

const configOf = (
  overrides: Partial<Pick<AgentHostConfig, 'publisher' | 'workspace'>> = {},
): Pick<AgentHostConfig, 'publisher' | 'userId' | 'workspace'> => ({
  publisher: EPublisher.AtlasBot,
  userId: 'user-1',
  workspace: workspaceOf(),
  ...overrides,
})

const secrets: EnvSecretsSource = {
  read: async () => ({
    env: { GH_TOKEN: 'secret-gh', GITHUB_TOKEN: 'secret-github', OTHER: 'kept' },
    names: ['GH_TOKEN', 'GITHUB_TOKEN', 'OTHER'],
  }),
}

const signingKey = { read: async () => null }
const operator = { read: async () => 'operator-token' }

let github: FakeBotGithub

beforeEach(() => {
  github = fakeBotGithub()
})

afterEach(() => {
  github.restore()
  setSystemTime()
})

const userTokens = { read: async () => github.userToken }

const publishing = (overrides: Parameters<typeof configOf>[0] = {}) =>
  publishingOf({
    config: configOf(overrides),
    bot: github.bot,
    github: userTokens,
    signingKey,
    envSecrets: secrets,
  })

describe('publishing as the operator', () => {
  it('keeps the operator reader, signing key and secrets', async () => {
    const own = publishingOf({
      config: configOf({ publisher: EPublisher.Operator }),
      bot: github.bot,
      github: operator,
      signingKey,
      envSecrets: secrets,
    })

    expect(own.github).toBe(operator)
    expect(own.signingKey).toBe(signingKey)
    expect(own.envSecrets).toBe(secrets)
    expect(own.prompts).toEqual([])
    expect(own.bot).toBeUndefined()
    expect(github.calls).toEqual([])
  })

  it('treats a session that names no publisher as the operator', () => {
    expect(publishing({ publisher: undefined }).bot).toBeUndefined()
  })
})

describe('publishing as the Atlas bot', () => {
  it('reads an installation token for the workspace repositories it may push to', async () => {
    github.repos['acme/gadgets'] = { id: 2, installation: 11, push: true }
    github.repos['other/thing'] = { id: 3, installation: 22, push: true }
    const bot = publishing({
      workspace: workspaceOf({
        additionalRepos: [{ repo: 'acme/gadgets' }, { repo: 'other/thing' }],
      }),
    })

    expect(await bot.github.read({ userId: 'user-1' })).toBe('inst-1')
    expect(github.mints).toMatchObject([{ installationId: '11', repositoryIds: [1, 2] }])
  })

  it('fails the read with the refusal, never with another token', async () => {
    github.repos['acme/widgets'] = { id: 1, installation: null, push: true }

    await expect(publishing().github.read({ userId: 'user-1' })).rejects.toThrow(
      /cannot publish to acme\/widgets.*not installed/,
    )
  })

  it('gives no token to a session without a repository', async () => {
    const bot = publishing({ workspace: workspaceOf({ remoteUrl: null }) })

    expect(await bot.github.read({ userId: 'user-1' })).toBeNull()
    expect(github.calls).toEqual([])
  })

  it('fails closed when the server has no bot', async () => {
    const without = publishingOf({
      config: configOf(),
      bot: undefined,
      github: operator,
      signingKey,
      envSecrets: secrets,
    })

    await expect(without.github.read({ userId: 'user-1' })).rejects.toThrow(/not available/)
    expect(await without.bot?.access({ repo: 'acme/widgets' })).toEqual({
      ok: false,
      reason: expect.stringContaining('not available'),
    })
  })

  it('sets up no signing key', () => {
    expect(publishing().signingKey).toBeUndefined()
  })

  it('tells the agent how to publish', () => {
    expect(publishing().prompts.map((prompt) => prompt.id)).toEqual(['github.bot-publishing'])
  })

  it('withholds a GitHub token stored as a secret', async () => {
    const read = await publishing().envSecrets?.read({ userId: 'user-1', projectId: null })

    expect(read).toEqual({ env: { OTHER: 'kept' }, names: ['OTHER'] })
  })

  it('answers the pod with a token for the repository it names', async () => {
    github.repos['acme/gadgets'] = { id: 2, installation: 11, push: true }

    const access = await publishing().bot?.access({ repo: 'acme/gadgets' })

    expect(access).toEqual({ ok: true, token: 'inst-1', permissions: github.permissions })
    expect(github.mints).toMatchObject([{ installationId: '11', repositoryIds: [2] }])
  })

  it('answers the pod with the reason when the bot is refused', async () => {
    github.repos['acme/widgets'] = { id: 1, installation: 11, push: false }

    expect(await publishing().bot?.access({ repo: 'acme/widgets' })).toEqual({
      ok: false,
      reason: expect.stringContaining('no push access to acme/widgets'),
    })
  })

  it('names commits after the bot', async () => {
    const bot = publishing()
    const token = await bot.github.read({ userId: 'user-1' })

    expect(
      await bot.identityOf({ token: token ?? '', signal: new AbortController().signal }),
    ).toEqual({
      name: 'atlas-by-dl[bot]',
      email: '302646805+atlas-by-dl[bot]@users.noreply.github.com',
    })
  })
})

describe('a bot token over a run of several hours', () => {
  it('leaves every command at least half an hour of validity and keeps the bot identity', async () => {
    setSystemTime(new Date(START))
    const bot = publishing()
    const cell = new ShellEnvCell({ identityOf: bot.identityOf })
    const refresh = githubTokenRefresher({
      reader: bot.github,
      cell,
      userId: 'user-1',
      sessionId: 'session-1',
      launchDirectory: '/work/widgets',
    })
    const seen = new Set<string>()

    for (let minute = 0; minute <= 5 * 60; minute += 7) {
      setSystemTime(new Date(START + minute * MINUTE))
      await refresh()
      const env = cell.current()
      const token = env['GH_TOKEN'] ?? ''
      seen.add(token)
      expect((github.expiries.get(token) ?? 0) - Date.now()).toBeGreaterThanOrEqual(30 * MINUTE)
      expect(Object.values(env)).toContain('atlas-by-dl[bot]')
    }

    expect(seen.size).toBeGreaterThanOrEqual(8)
  })

  it('keeps the previous token and identity through a GitHub outage', async () => {
    setSystemTime(new Date(START))
    const bot = publishing()
    const cell = new ShellEnvCell({ identityOf: bot.identityOf })
    const refresh = githubTokenRefresher({
      reader: bot.github,
      cell,
      userId: 'user-1',
      sessionId: 'session-1',
      launchDirectory: '/work/widgets',
    })
    await refresh()
    const before = cell.current()

    github.outage = true
    setSystemTime(new Date(START + 45 * MINUTE))
    await refresh()

    expect(cell.current()).toEqual(before)
  })
})
