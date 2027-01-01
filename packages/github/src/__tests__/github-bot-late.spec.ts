import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { fakeBotGithub, type FakeBotGithub, type FakeBotStep } from '../github-bot.fixture'

const WIDGETS = 'acme/widgets'
const GADGETS = 'acme/gadgets'

let github: FakeBotGithub

beforeEach(() => {
  github = fakeBotGithub()
  github.repos[GADGETS] = { id: 2, installation: 11, push: true }
})

afterEach(() => {
  github.restore()
})

const access = (args: { repos?: string[]; userToken?: string | null; userId?: string } = {}) =>
  github.bot.access({
    userId: args.userId ?? 'user-1',
    userToken: async () => (args.userToken === undefined ? github.userToken : args.userToken),
    repos: args.repos ?? [WIDGETS],
  })

const reached = async (call: string): Promise<void> => {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (github.calls.includes(call)) return
    await Bun.sleep(1)
  }
  throw new Error(`GitHub was never asked ${call}`)
}

const held = async (step: FakeBotStep, call: string) => {
  const release = github.hold(step)
  const late = access()
  await reached(call)
  return { late, release }
}

const MINT = 'POST /app/installations/11/access_tokens'
const PROOF = `GET /repos/${WIDGETS}`

describe('a success that arrives after a refusal', () => {
  it('revokes a token minted for a connection that is gone by now, and refuses it', async () => {
    const { late, release } = await held('mint', MINT)

    await access({ userToken: null })
    release()
    const answer = await late

    expect(answer).toMatchObject({ ok: false })
    expect(github.revoked).toEqual(['inst-1'])
  })

  it('does not keep a proof that was under way when GitHub rejected the credential', async () => {
    const { late, release } = await held('proof', PROOF)
    github.failures.proof = { status: 401 }

    await access({ repos: [GADGETS] })
    release()
    expect(await late).toMatchObject({ ok: false })

    github.calls.length = 0
    expect(await access()).toMatchObject({ ok: false })
    expect(github.calls).toContain(PROOF)
  })

  it('does not join a mint that began before the refusal', async () => {
    const { late, release } = await held('mint', MINT)
    await access({ userToken: null })

    const renewed = await access()
    release()
    await late

    expect(renewed).toMatchObject({ ok: true, token: 'inst-2' })
    expect(github.revoked).toEqual(['inst-1'])
  })

  it('keeps a mint that a refusal of another repository overtook', async () => {
    const { late, release } = await held('mint', MINT)
    github.failures.proofOf = { [GADGETS]: { status: 404 } }

    await access({ repos: [GADGETS] })
    release()

    expect(await late).toMatchObject({ ok: true, token: 'inst-1' })
    expect(github.revoked).toEqual([])
  })

  it('keeps a mint that a refusal of another owner overtook', async () => {
    const { late, release } = await held('mint', MINT)

    await access({ userId: 'user-2', userToken: null })
    release()

    expect(await late).toMatchObject({ ok: true, token: 'inst-1' })
  })
})
