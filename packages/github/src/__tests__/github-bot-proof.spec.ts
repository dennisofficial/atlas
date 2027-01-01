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

const access = (args: { fresh?: boolean; userToken?: string | null } = {}) =>
  github.bot.access({
    userId: 'user-1',
    userToken: async () => (args.userToken === undefined ? github.userToken : args.userToken),
    repos: ['acme/widgets'],
    fresh: args.fresh,
  })

const proofs = (): number =>
  github.calls.filter((call) => call === 'GET /repos/acme/widgets').length

const reasonOf = async (asked: ReturnType<typeof access>): Promise<string> => {
  const answer = await asked
  return answer.ok ? '' : answer.reason
}

const takeAwayPush = (): void => {
  github.repos['acme/widgets'] = { id: 1, installation: 11, push: false }
}

describe('GithubBot.access, how long a proof of push access lasts', () => {
  it('asks GitHub again after five minutes, and keeps the token it holds', async () => {
    await access()
    setSystemTime(minutes(4))
    await access()
    expect(proofs()).toBe(1)

    setSystemTime(minutes(6))
    const later = await access()

    expect(proofs()).toBe(2)
    expect(later).toMatchObject({ ok: true, token: 'inst-1' })
    expect(github.mints).toHaveLength(1)
  })

  it('asks again whenever the caller wants a fresh proof', async () => {
    await access()
    await access({ fresh: true })

    expect(proofs()).toBe(2)
    expect(github.mints).toHaveLength(1)
  })

  it('stops handing out the token once push access is gone', async () => {
    await access()
    takeAwayPush()
    setSystemTime(minutes(6))

    expect(await reasonOf(access())).toContain('no push access to acme/widgets')
  })

  it('drops the proof it holds when a fresh one fails', async () => {
    await access()
    takeAwayPush()
    await access({ fresh: true })

    expect(await reasonOf(access())).toContain('no push access to acme/widgets')
  })

  it('refuses a disconnected user at once, whatever it still holds', async () => {
    await access()

    expect(await reasonOf(access({ userToken: null }))).toContain('no GitHub connection')
  })

  it('never carries a proof over to another credential', async () => {
    await access()
    github.userToken = 'second-credential'

    await access()

    expect(proofs()).toBe(2)
  })
})

describe('GithubBot.access, a refusal against an outage', () => {
  it.each([401, 403, 404])('answers %i on the access check with a refusal', async (status) => {
    github.failures.proof = { status }

    expect(await reasonOf(access())).toContain('acme/widgets')
    expect(github.mints).toHaveLength(0)
  })

  it('says to reconnect when GitHub rejects the credential', async () => {
    github.failures.proof = { status: 401 }

    expect(await reasonOf(access())).toContain('rejected your GitHub connection')
  })

  it.each([401, 403, 404, 422])('answers %i on the mint with a refusal', async (status) => {
    github.failures.mint = { status }

    expect(await reasonOf(access())).toContain(`GitHub answered ${status}`)
  })

  it('answers 403 on the installation lookup with a refusal', async () => {
    github.failures.installation = { status: 403 }

    expect(await reasonOf(access())).toContain('GitHub answered 403')
  })

  it('throws on a rate limit of the access check', async () => {
    github.userToken = 'rate-limited-credential'
    github.failures.proof = { status: 403, headers: { 'retry-after': '1' } }

    await expect(access()).rejects.toThrow('403')
  })

  it('throws on a 5xx from the mint', async () => {
    github.failures.mint = { status: 503 }

    await expect(access()).rejects.toThrow('503')
  })
})
