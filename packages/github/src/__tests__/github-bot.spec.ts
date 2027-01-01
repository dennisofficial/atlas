import { afterEach, beforeEach, describe, expect, it, setSystemTime } from 'bun:test'

import { fakeBotGithub, type FakeBotGithub } from '../github-bot.fixture'

const NOW = new Date('2027-01-01T10:00:00.000Z')
const minutes = (count: number): Date => new Date(NOW.getTime() + count * 60_000)

let github: FakeBotGithub

beforeEach(() => {
  setSystemTime(NOW)
  github = fakeBotGithub()
})

afterEach(() => {
  github.restore()
  setSystemTime()
})

const access = (repos: readonly string[] = ['acme/widgets'], userId = 'user-1') =>
  github.bot.access({ userId, userToken: async () => github.userToken, repos })

describe('GithubBot.access', () => {
  it('mints a token limited to the repository asked for, by its id', async () => {
    const granted = await access()

    expect(granted).toMatchObject({ ok: true, token: 'inst-1' })
    expect(github.mints).toMatchObject([{ installationId: '11', repositoryIds: [1] }])
    expect(github.mints[0]?.repositories).toBeUndefined()
  })

  it('mints for the repository the access check answered for, when GitHub redirects', async () => {
    github.repos['acme/widgets'] = { id: 1, installation: 11, push: true, movedTo: 'newco/vault' }
    github.repos['newco/vault'] = { id: 900, installation: 22, push: true }

    const granted = await access()

    expect(granted.ok).toBe(true)
    expect(github.calls).toContain('GET /repos/newco/vault/installation')
    expect(github.mints).toMatchObject([{ installationId: '22', repositoryIds: [900] }])
    expect(github.mints[0]?.repositories).toBeUndefined()
  })

  it('adds the other repositories of the same installation the user can push to', async () => {
    github.repos['acme/gadgets'] = { id: 2, installation: 11, push: true }
    github.repos['acme/readonly'] = { id: 3, installation: 11, push: false }
    github.repos['other/thing'] = { id: 4, installation: 22, push: true }

    await access(['acme/widgets', 'acme/gadgets', 'acme/readonly', 'other/thing'])

    expect(github.mints).toMatchObject([{ installationId: '11', repositoryIds: [1, 2] }])
  })

  it('leaves out another repository that moved to an installation it does not share', async () => {
    github.repos['acme/gadgets'] = { id: 2, installation: 11, push: true, movedTo: 'newco/gadgets' }
    github.repos['newco/gadgets'] = { id: 2, installation: 22, push: true }

    await access(['acme/widgets', 'acme/gadgets'])

    expect(github.mints).toMatchObject([{ installationId: '11', repositoryIds: [1] }])
  })

  it('keeps the other repositories of an organisation that was renamed', async () => {
    github.repos['acme/widgets'] = { id: 1, installation: 11, push: true, movedTo: 'newco/widgets' }
    github.repos['newco/widgets'] = { id: 1, installation: 11, push: true }
    github.repos['acme/gadgets'] = { id: 2, installation: 11, push: true, movedTo: 'newco/gadgets' }
    github.repos['newco/gadgets'] = { id: 2, installation: 11, push: true }

    await access(['acme/widgets', 'acme/gadgets'])

    expect(github.mints).toMatchObject([{ installationId: '11', repositoryIds: [1, 2] }])
  })

  it('asks for the permissions publishing needs, out of those the installation has', async () => {
    github.permissions = {
      checks: 'read',
      contents: 'write',
      issues: 'write',
      metadata: 'read',
      pull_requests: 'write',
      repository_hooks: 'write',
      statuses: 'write',
    }

    await access()

    expect(github.mints[0]?.permissions).toEqual({
      checks: 'read',
      contents: 'write',
      issues: 'write',
      metadata: 'read',
      pull_requests: 'write',
      statuses: 'read',
    })
  })

  it('asks for actions and workflows only from an installation that has them', async () => {
    github.permissions = {
      actions: 'write',
      contents: 'write',
      issues: 'read',
      pull_requests: 'write',
      workflows: 'write',
    }

    await access()

    expect(github.mints[0]?.permissions).toEqual({
      actions: 'read',
      contents: 'write',
      issues: 'read',
      pull_requests: 'write',
      workflows: 'write',
    })
  })

  it('reuses a token with more than half an hour left, and mints again below that', async () => {
    await access()
    setSystemTime(minutes(29))
    const reused = await access()
    setSystemTime(minutes(31))
    const fresh = await access()

    expect(reused).toMatchObject({ token: 'inst-1' })
    expect(fresh).toMatchObject({ token: 'inst-2' })
    expect(github.mints).toHaveLength(2)
  })

  it('never hands one user the token minted for another', async () => {
    await access()
    const second = await access(['acme/widgets'], 'user-2')

    expect(second).toMatchObject({ token: 'inst-2' })
  })

  it('mints once for calls that arrive together', async () => {
    await Promise.all([access(), access(), access()])

    expect(github.mints).toHaveLength(1)
  })

  it('refuses a repository without the App, naming it and the permissions it needs', async () => {
    github.repos['acme/widgets'] = { id: 1, installation: null, push: true }

    const refused = await access()

    expect(refused).toMatchObject({ ok: false })
    expect(refused.ok ? '' : refused.reason).toContain('not installed on acme/widgets')
    expect(refused.ok ? '' : refused.reason).toContain('contents: write')
    expect(github.mints).toHaveLength(0)
  })

  it('refuses an installation that lacks a permission, naming it', async () => {
    github.permissions = { contents: 'write', pull_requests: 'read' }

    const refused = await access()

    expect(refused.ok ? '' : refused.reason).toContain(
      'acme/widgets lacks the pull_requests: write permission',
    )
    expect(github.mints).toHaveLength(0)
  })

  it('refuses a repository the user cannot push to, whatever the App can do', async () => {
    github.repos['acme/widgets'] = { id: 1, installation: 11, push: false }

    const refused = await access()

    expect(refused.ok ? '' : refused.reason).toContain(
      'your GitHub account has no push access to acme/widgets',
    )
    expect(github.mints).toHaveLength(0)
  })

  it('refuses a user with no GitHub connection', async () => {
    const refused = await github.bot.access({
      userId: 'user-1',
      userToken: async () => null,
      repos: ['acme/widgets'],
    })

    expect(refused.ok ? '' : refused.reason).toContain('no GitHub connection')
    expect(github.mints).toHaveLength(0)
  })

  it('refuses when the server has no App credentials', async () => {
    const refused = await github.unconfigured.access({
      userId: 'user-1',
      userToken: async () => github.userToken,
      repos: ['acme/widgets'],
    })

    expect(refused.ok ? '' : refused.reason).toContain('not configured')
  })

  it('throws on an outage, so a caller keeps the token it holds', async () => {
    github.outage = true

    await expect(access()).rejects.toThrow('502')
  })
})

describe('GithubBot.identity', () => {
  it('is the bot user of the App, with its noreply address, read once', async () => {
    const first = await github.bot.identity({ token: 'inst-1' })
    await github.bot.identity({ token: 'inst-2' })

    expect(first).toEqual({
      name: 'atlas-by-dl[bot]',
      email: '302646805+atlas-by-dl[bot]@users.noreply.github.com',
    })
    expect(github.calls.filter((call) => call === 'GET /app')).toHaveLength(1)
  })
})
