import { afterEach, beforeEach, describe, expect, it, setSystemTime } from 'bun:test'

import { fakeBotGithub, type FakeBotFailure, type FakeBotGithub } from '../github-bot.fixture'
import { resetGithubLogSink, setGithubLogSink } from '../github-log'

const NOW = new Date('2027-01-01T10:00:00.000Z')
const minutes = (count: number): Date => new Date(NOW.getTime() + count * 60_000)

const WIDGETS = 'acme/widgets'
const GADGETS = 'acme/gadgets'

let github: FakeBotGithub
let errors: string[]

beforeEach(() => {
  setSystemTime(NOW)
  github = fakeBotGithub()
  github.repos[GADGETS] = { id: 2, installation: 11, push: true }
  errors = []
  setGithubLogSink(() => ({
    log: () => {},
    warn: () => {},
    error: (message) => errors.push(String(message)),
  }))
})

afterEach(() => {
  resetGithubLogSink()
  github.restore()
  setSystemTime()
})

const access = (
  args: { repos?: string[]; userId?: string; userToken?: string | null; fresh?: boolean } = {},
) =>
  github.bot.access({
    userId: args.userId ?? 'user-1',
    userToken: async () => (args.userToken === undefined ? github.userToken : args.userToken),
    repos: args.repos ?? [WIDGETS],
    fresh: args.fresh,
  })

const tokenOf = async (asked: ReturnType<typeof access>): Promise<string> => {
  const answer = await asked
  if (!answer.ok) throw new Error(answer.reason)
  return answer.token
}

const reasonOf = async (asked: ReturnType<typeof access>): Promise<string> => {
  const answer = await asked
  return answer.ok ? '' : answer.reason
}

const takeAwayPush = (repo = WIDGETS, id = 1): void => {
  github.repos[repo] = { id, installation: 11, push: false }
}

describe('a refusal ends the tokens that are already out', () => {
  it('revokes every token of the owner once the GitHub connection is gone', async () => {
    const first = await tokenOf(access())
    const second = await tokenOf(access({ repos: [GADGETS] }))
    const other = await tokenOf(access({ userId: 'user-2', repos: [GADGETS] }))

    expect(await reasonOf(access({ userToken: null }))).toContain('no GitHub connection')

    expect([...github.revoked].sort()).toEqual([first, second].sort())
    expect(github.revoked).not.toContain(other)
  })

  it('revokes every token of the credential GitHub rejects', async () => {
    const first = await tokenOf(access())
    const second = await tokenOf(access({ repos: [GADGETS] }))
    github.failures.proof = { status: 401 }

    await access({ fresh: true })

    expect([...github.revoked].sort()).toEqual([first, second].sort())
  })

  it('revokes the tokens that cover the repository push access was lost on, and no other', async () => {
    const both = await tokenOf(access({ repos: [WIDGETS, GADGETS] }))
    const widgets = await tokenOf(access())
    const gadgets = await tokenOf(access({ repos: [GADGETS] }))
    takeAwayPush()

    await access({ fresh: true })

    expect([...github.revoked].sort()).toEqual([both, widgets].sort())
    expect(await tokenOf(access({ repos: [GADGETS] }))).toBe(gadgets)
  })

  it('finds the token of a repository that has been renamed since', async () => {
    github.repos['acme/old'] = { id: 7, installation: 11, push: true, movedTo: 'acme/new' }
    github.repos['acme/new'] = { id: 7, installation: 11, push: true }
    const held = await tokenOf(access({ repos: ['acme/old'] }))
    github.failures.proof = { status: 404 }

    await access({ repos: ['acme/new'], fresh: true })

    expect(github.revoked).toEqual([held])
  })

  it('mints anew for a session that shared the token, once it is proven again', async () => {
    const shared = await tokenOf(access())
    expect(await tokenOf(access())).toBe(shared)
    takeAwayPush()
    await access({ fresh: true })
    github.repos[WIDGETS] = { id: 1, installation: 11, push: true }
    setSystemTime(minutes(1))

    const renewed = await tokenOf(access())

    expect(renewed).not.toBe(shared)
    expect(github.revoked).toEqual([shared])
  })

  it.each<[string, FakeBotFailure]>([
    ['a 5xx', { status: 503 }],
    ['a 429', { status: 429 }],
    ['a rate-limit 403', { status: 403, headers: { 'retry-after': '1' } }],
    [
      'a secondary rate limit without its headers',
      { status: 403, message: 'You have exceeded a secondary rate limit. Please wait.' },
    ],
    [
      'an abuse detection 403 without headers',
      { status: 403, message: 'You have triggered an abuse detection mechanism.' },
    ],
    ['an exhausted budget 403', { status: 403, message: 'API rate limit exceeded for user.' }],
  ])('revokes nothing on %s', async (name, failure) => {
    github.userToken = `credential for ${name}`
    await access()
    github.failures.proof = failure

    await expect(access({ fresh: true })).rejects.toThrow(String(failure.status))

    expect(github.revoked).toEqual([])
  })

  it('tries a failed revoke once more', async () => {
    const held = await tokenOf(access())
    github.failures.revoke = { status: 502, times: 1 }

    expect(await reasonOf(access({ userToken: null }))).toContain('no GitHub connection')

    expect(github.revoked).toEqual([held])
    expect(errors).toEqual([])
  })

  it('still refuses, and logs it without the token, when the revoke keeps failing', async () => {
    const held = await tokenOf(access())
    github.failures.revoke = { status: 502, times: 2 }

    expect(await reasonOf(access({ userToken: null }))).toContain('no GitHub connection')

    expect(github.calls.filter((call) => call === 'DELETE /installation/token')).toHaveLength(2)
    expect(errors.join('\n')).toContain('could not revoke')
    expect(errors.join('\n')).not.toContain(held)
  })

  it('does not ask GitHub to revoke one token twice', async () => {
    await access()

    await access({ userToken: null })
    await access({ userToken: null })

    expect(github.revoked).toHaveLength(1)
  })
})

describe('a 401 on an additional repository', () => {
  it('is a refusal of the connection, and ends its tokens and proofs', async () => {
    const both = await tokenOf(access({ repos: [WIDGETS, GADGETS] }))
    const alone = await tokenOf(access())
    github.failures.proofOf = { [GADGETS]: { status: 401 } }
    setSystemTime(minutes(6))

    const reason = await reasonOf(access({ repos: [WIDGETS, GADGETS] }))

    expect(reason).toContain('rejected your GitHub connection')
    expect([...github.revoked].sort()).toEqual([both, alone].sort())
    github.calls.length = 0
    await access()
    expect(github.calls).toContain(`GET /repos/${WIDGETS}`)
  })

  it.each([403, 404])(
    'but %i only leaves that repository out, and ends the tokens covering it',
    async (status) => {
      const both = await tokenOf(access({ repos: [WIDGETS, GADGETS] }))
      const alone = await tokenOf(access())
      github.failures.proofOf = { [GADGETS]: { status } }
      setSystemTime(minutes(6))

      const narrowed = await tokenOf(access({ repos: [WIDGETS, GADGETS] }))

      expect(github.revoked).toEqual([both])
      expect(narrowed).toBe(alone)
    },
  )
})
