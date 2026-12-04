import { beforeEach, describe, expect, it } from 'bun:test'

import { EAccountOrigin, EAccountStatus, EAuthKind, EAuthProvider } from '@dltech/atlas-core'
import { db } from '@dltech/atlas-db'
import { seedUser, useTestDatabase } from '@dltech/atlas-db/testing'

import { rotateActiveAccount } from '../account-rotation'

const USER = 'rotation-user'
const OTHER_USER = 'rotation-other-user'
const PROVIDER = EAuthProvider.Anthropic

const accountAt = async (args: {
  id: string
  createdAt: string
  provider?: string
  kind?: string
  status?: string
  userId?: string
}): Promise<void> => {
  await db.orm.public.AgentAccount.create({
    id: args.id,
    provider: args.provider ?? PROVIDER,
    kind: args.kind ?? EAuthKind.Oauth,
    origin: EAccountOrigin.Login,
    label: args.id,
    status: args.status ?? EAccountStatus.Active,
    sealedSecret: 'sealed',
    userId: args.userId ?? USER,
    createdAt: new Date(args.createdAt),
    updatedAt: new Date(args.createdAt),
  })
}

const pointAt = async (args: {
  accountId: string
  provider?: string
  userId?: string
}): Promise<void> => {
  const userId = args.userId ?? USER
  const provider = args.provider ?? PROVIDER
  await db.orm.public.ActiveAccount.upsert({
    create: { userId, provider, accountId: args.accountId },
    update: { accountId: args.accountId },
    conflictOn: { userId, provider },
  })
}

const activeAt = async (args: {
  provider?: string
  userId?: string
}): Promise<{ accountId: string; updatedAt: Date } | undefined> => {
  const row = await db.orm.public.ActiveAccount.first({
    userId: args.userId ?? USER,
    provider: args.provider ?? PROVIDER,
  })
  return row === null ? undefined : { accountId: row.accountId, updatedAt: row.updatedAt }
}

const rotate = (args: {
  fromAccountId: string
  tried?: readonly string[]
  provider?: string
}): Promise<string | undefined> =>
  rotateActiveAccount({
    db,
    userId: USER,
    provider: args.provider ?? PROVIDER,
    fromAccountId: args.fromAccountId,
    tried: args.tried ?? [],
  })

describe('rotateActiveAccount', () => {
  useTestDatabase()

  beforeEach(async () => {
    await seedUser({ db, id: USER })
    await seedUser({ db, id: OTHER_USER })
  })

  it('moves the pointer from the used-up account to the next one of the same kind', async () => {
    await accountAt({ id: 'acc-a', createdAt: '2026-01-01T00:00:00.000Z' })
    await accountAt({ id: 'acc-b', createdAt: '2026-02-01T00:00:00.000Z' })
    await pointAt({ accountId: 'acc-a' })

    expect(await rotate({ fromAccountId: 'acc-a' })).toBe('acc-b')
    expect((await activeAt({}))?.accountId).toBe('acc-b')
  })

  it('answers the account another session already moved the pointer to, without writing', async () => {
    await accountAt({ id: 'acc-a', createdAt: '2026-01-01T00:00:00.000Z' })
    await accountAt({ id: 'acc-b', createdAt: '2026-02-01T00:00:00.000Z' })
    await pointAt({ accountId: 'acc-b' })
    const before = await activeAt({})

    expect(await rotate({ fromAccountId: 'acc-a' })).toBe('acc-b')
    expect(await activeAt({})).toEqual(before)
  })

  it('answers nothing when every account of that kind is used up', async () => {
    await accountAt({ id: 'acc-a', createdAt: '2026-01-01T00:00:00.000Z' })
    await accountAt({ id: 'acc-b', createdAt: '2026-02-01T00:00:00.000Z' })
    await pointAt({ accountId: 'acc-b' })

    expect(await rotate({ fromAccountId: 'acc-b', tried: ['acc-a'] })).toBeUndefined()
  })

  it('never takes an account of another provider or another user', async () => {
    await accountAt({ id: 'acc-a', createdAt: '2026-01-01T00:00:00.000Z' })
    await accountAt({
      id: 'acc-openai',
      provider: EAuthProvider.OpenAI,
      createdAt: '2026-02-01T00:00:00.000Z',
    })
    await accountAt({
      id: 'acc-elsewhere',
      userId: OTHER_USER,
      createdAt: '2026-03-01T00:00:00.000Z',
    })
    await pointAt({ accountId: 'acc-a' })

    expect(await rotate({ fromAccountId: 'acc-a' })).toBeUndefined()
    expect((await activeAt({}))?.accountId).toBe('acc-a')
  })

  it('never takes an api key account for a plan account', async () => {
    await accountAt({ id: 'acc-plan', createdAt: '2026-01-01T00:00:00.000Z' })
    await accountAt({
      id: 'acc-key',
      kind: EAuthKind.ApiKey,
      createdAt: '2026-02-01T00:00:00.000Z',
    })
    await pointAt({ accountId: 'acc-plan' })

    expect(await rotate({ fromAccountId: 'acc-plan' })).toBeUndefined()
  })

  it('skips an expired account', async () => {
    await accountAt({ id: 'acc-a', createdAt: '2026-01-01T00:00:00.000Z' })
    await accountAt({
      id: 'acc-expired',
      status: EAccountStatus.Expired,
      createdAt: '2026-02-01T00:00:00.000Z',
    })
    await accountAt({ id: 'acc-c', createdAt: '2026-03-01T00:00:00.000Z' })
    await pointAt({ accountId: 'acc-a' })

    expect(await rotate({ fromAccountId: 'acc-a' })).toBe('acc-c')
  })
})
