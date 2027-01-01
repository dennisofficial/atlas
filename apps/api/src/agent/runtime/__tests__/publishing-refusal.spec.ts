import { afterEach, beforeEach, describe, expect, it, setSystemTime } from 'bun:test'

import { EPublisher } from '@dltech/atlas-core'
import { fakeBotGithub, type FakeBotGithub } from '@dltech/atlas-github/testing'

import { githubRefusalHook } from '../github-refusal-hook'
import { githubTokenRefresher } from '../github-token-refresh'
import { publishingOf } from '../publishing'
import { ShellEnvCell } from '../shell-env'

const MINUTE = 60_000
const START = Date.parse('2027-01-01T00:00:00.000Z')
const LAUNCH = '/work/widgets'

let github: FakeBotGithub
let connected: boolean

beforeEach(() => {
  setSystemTime(new Date(START))
  github = fakeBotGithub()
  connected = true
})

afterEach(() => {
  github.restore()
  setSystemTime()
})

const after = (count: number): void => {
  setSystemTime(new Date(START + count * MINUTE))
}

const session = () => {
  const publishing = publishingOf({
    config: {
      publisher: EPublisher.AtlasBot,
      userId: 'user-1',
      workspace: {
        remoteUrl: 'https://github.com/acme/widgets.git',
        baseBranch: null,
        additionalRepos: [],
        setupScript: '',
      },
    },
    bot: github.bot,
    github: { read: async () => (connected ? github.userToken : null) },
    signingKey: undefined,
    envSecrets: undefined,
  })
  const cell = new ShellEnvCell({ identityOf: publishing.identityOf })
  const refresh = githubTokenRefresher({
    reader: publishing.github,
    cell,
    userId: 'user-1',
    sessionId: 'session-1',
    launchDirectory: LAUNCH,
  })
  return { publishing, cell, refresh }
}

const takeAwayPush = (): void => {
  github.repos['acme/widgets'] = { id: 1, installation: 11, push: false }
}

const credentialFill = async (env: Record<string, string>): Promise<string> => {
  const fill = Bun.spawn(['git', 'credential', 'fill'], {
    env: {
      PATH: process.env['PATH'] ?? '',
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_TERMINAL_PROMPT: '0',
      ...env,
    },
    stdin: new TextEncoder().encode('protocol=https\nhost=github.com\n\n'),
    stdout: 'ignore',
    stderr: 'pipe',
  })
  await fill.exited
  return new Response(fill.stderr).text()
}

const expectRevoked = (args: { env: Record<string, string>; why: string }): void => {
  expect(args.env['GH_TOKEN']).toBeUndefined()
  expect(Object.values(args.env).join('\n')).not.toContain('inst-')
  expect(args.env['ATLAS_GITHUB_REFUSAL']).toContain(args.why)
}

describe('a bot token the session may no longer hold', () => {
  it('leaves the shell once push access is gone, and git says why', async () => {
    const { cell, refresh } = session()
    await refresh()
    takeAwayPush()
    after(6)
    await refresh()

    const env = cell.current()
    expectRevoked({ env, why: 'no push access to acme/widgets' })
    expect(Object.values(env)).toContain('atlas-by-dl[bot]')
    expect(cell.refusal()).toContain('no push access to acme/widgets')
    expect(await credentialFill(env)).toContain('no push access to acme/widgets')
  })

  it('leaves the shell at once when the owner disconnects GitHub', async () => {
    const { cell, refresh } = session()
    await refresh()
    connected = false
    after(1)
    await refresh()

    expectRevoked({ env: cell.current(), why: 'no GitHub connection' })
  })

  it.each([401, 403, 404])('leaves the shell when GitHub answers %i', async (status) => {
    const { cell, refresh } = session()
    await refresh()
    github.failures.proof = { status }
    after(6)
    await refresh()

    expectRevoked({ env: cell.current(), why: 'acme/widgets' })
  })

  it('stays through an outage until it expires, then leaves', async () => {
    const { cell, refresh } = session()
    await refresh()
    github.outage = true

    after(59)
    await refresh()
    expect(cell.current()['GH_TOKEN']).toBe('inst-1')

    after(61)
    await refresh()
    expectRevoked({ env: cell.current(), why: 'expired' })
  })

  it('comes back when access does', async () => {
    const { cell, refresh } = session()
    await refresh()
    takeAwayPush()
    after(6)
    await refresh()
    github.repos['acme/widgets'] = { id: 1, installation: 11, push: true }
    after(7)
    await refresh()

    expect(cell.current()['GH_TOKEN']).toBe('inst-2')
    expect(github.revoked).toEqual(['inst-1'])
    expect(cell.current()['ATLAS_GITHUB_REFUSAL']).toBeUndefined()
    expect(cell.refusal()).toBeUndefined()
  })
})

describe('publish_branch and the proof of push access', () => {
  it('proves push access again on every publish', async () => {
    const { publishing, refresh } = session()
    await refresh()
    takeAwayPush()

    expect(await publishing.bot?.access({ repo: 'acme/widgets' })).toEqual({
      ok: false,
      reason: expect.stringContaining('no push access to acme/widgets'),
    })
  })
})

describe('the GitHub requests of a normal session', () => {
  it('is one access check each five minutes and a mint each half hour', async () => {
    const { refresh } = session()
    await refresh()
    github.calls.length = 0

    for (let minute = 1; minute <= 60; minute += 1) {
      after(minute)
      await refresh()
    }

    const count = (wanted: string): number => github.calls.filter((call) => call === wanted).length
    expect({
      accessChecks: count('GET /repos/acme/widgets'),
      installationReads: count('GET /repos/acme/widgets/installation'),
      mints: count('POST /app/installations/11/access_tokens'),
      all: github.calls.length,
    }).toEqual({ accessChecks: 12, installationReads: 2, mints: 2, all: 16 })
  })
})

describe('the agent and a refused token', () => {
  const afterTool = async (hook: ReturnType<typeof githubRefusalHook>) =>
    (
      await hook.run({
        call: { id: 'call-1', name: 'bash', input: {} } as never,
        result: {} as never,
        projectDirectory: LAUNCH,
        signal: new AbortController().signal,
      })
    ).additionalContext

  it('is told why once, and again only when the reason changes', async () => {
    const { cell, refresh } = session()
    const hook = githubRefusalHook({ refusal: () => cell.refusal() })
    await refresh()
    expect(await afterTool(hook)).toBeUndefined()

    takeAwayPush()
    after(6)
    await refresh()
    expect(await afterTool(hook)).toContain('no push access to acme/widgets')
    expect(await afterTool(hook)).toBeUndefined()

    connected = false
    after(7)
    await refresh()
    expect(await afterTool(hook)).toContain('no GitHub connection')
  })
})
