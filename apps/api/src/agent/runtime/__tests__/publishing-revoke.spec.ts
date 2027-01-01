import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { EPublisher } from '@dltech/atlas-core'
import { fakeBotGithub, type FakeBotGithub } from '@dltech/atlas-github/testing'

import { githubTokenRefresher } from '../github-token-refresh'
import { publishingOf } from '../publishing'
import { ShellEnvCell, type IdentityLookup } from '../shell-env'

const LAUNCH = '/work/widgets'
const signal = new AbortController().signal

let github: FakeBotGithub

beforeEach(() => {
  github = fakeBotGithub()
})

afterEach(() => {
  github.restore()
})

const heldBack = <Value>(value: Value) => {
  let release = (): void => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  return { read: async () => gate.then(() => value), release: () => release() }
}

const session = () => {
  const refused: string[] = []
  const cellRef: { cell?: ShellEnvCell } = {}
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
    github: { read: async () => github.userToken },
    signingKey: undefined,
    envSecrets: undefined,
    onRefused: (reason) => {
      refused.push(reason)
      cellRef.cell?.revoke({ reason, launchDirectory: LAUNCH })
    },
  })
  const cell = new ShellEnvCell({ identityOf: publishing.identityOf })
  cellRef.cell = cell
  const refresh = githubTokenRefresher({
    reader: publishing.github,
    cell,
    userId: 'user-1',
    sessionId: 'session-1',
    launchDirectory: LAUNCH,
  })
  return { publishing, cell, refresh, refused }
}

const takeAwayPush = (): void => {
  github.repos['acme/widgets'] = { id: 1, installation: 11, push: false }
}

describe('a refusal in publish_branch', () => {
  it('ends the token the shell holds and clears it from the shell', async () => {
    const { publishing, cell, refresh, refused } = session()
    await refresh()
    takeAwayPush()

    const answer = await publishing.bot?.access({ repo: 'acme/widgets' })

    expect(answer).toEqual({
      ok: false,
      reason: expect.stringContaining('no push access to acme/widgets'),
    })
    expect(github.revoked).toEqual(['inst-1'])
    expect(cell.current()['GH_TOKEN']).toBeUndefined()
    expect(cell.current()['ATLAS_GITHUB_REFUSAL']).toContain('no push access to acme/widgets')
    expect(refused).toHaveLength(1)
  })

  it('says nothing to the shell when GitHub is only unreachable', async () => {
    const { publishing, cell, refresh, refused } = session()
    await refresh()
    github.outage = true

    await expect(publishing.bot?.access({ repo: 'acme/widgets' })).rejects.toThrow('502')

    expect(cell.current()['GH_TOKEN']).toBe('inst-1')
    expect(refused).toEqual([])
    expect(github.revoked).toEqual([])
  })
})

describe('a token read that a refusal overtook', () => {
  it('is not installed by the refresh that was reading it', async () => {
    const late = heldBack('ghs_late')
    const cell = new ShellEnvCell({ identityOf: async () => ({ name: 'n', email: 'e' }) })
    const refresh = githubTokenRefresher({
      reader: late,
      cell,
      userId: 'user-1',
      sessionId: 'session-1',
      launchDirectory: LAUNCH,
    })

    const refreshing = refresh()
    cell.revoke({ reason: 'no push access', launchDirectory: LAUNCH })
    late.release()
    await refreshing

    expect(cell.current()['GH_TOKEN']).toBeUndefined()
    expect(cell.refusal()).toBe('no push access')
  })

  it('is not written back once the identity lookup for it returns', async () => {
    const identity = heldBack({ name: 'n', email: 'e' })
    const identityOf: IdentityLookup = () => identity.read()
    const cell = new ShellEnvCell({ identityOf })

    const refreshing = cell.refresh({
      token: 'ghs_late',
      signing: null,
      launchDirectory: LAUNCH,
      signal,
    })
    cell.revoke({ reason: 'no push access', launchDirectory: LAUNCH })
    identity.release()
    await refreshing

    expect(cell.current()['GH_TOKEN']).toBeUndefined()
    expect(cell.refusal()).toBe('no push access')
  })

  it('does not stop the next refresh from installing a proven token', async () => {
    const { cell, refresh } = session()
    await refresh()
    cell.revoke({ reason: 'no push access', launchDirectory: LAUNCH })

    await refresh()

    expect(cell.current()['GH_TOKEN']).toBe('inst-1')
    expect(cell.refusal()).toBeUndefined()
  })
})
