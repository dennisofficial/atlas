import { nextRotationAccountOf } from '@dltech/atlas-core'
import { db, type Db } from '@dltech/atlas-db'
import type { LogPort } from '@dltech/atlas-observability'

export type AccountRotationArgs = {
  provider: string
  fromAccountId: string
  tried: readonly string[]
}

export type AccountRotation = (args: AccountRotationArgs) => Promise<string | undefined>

export const rotateActiveAccount = async (
  args: AccountRotationArgs & { db: Db; userId: string },
): Promise<string | undefined> => {
  const accounts = await args.db.orm.public.AgentAccount.where({
    userId: args.userId,
    provider: args.provider,
  }).all()
  const next = nextRotationAccountOf({
    accounts,
    fromAccountId: args.fromAccountId,
    tried: args.tried,
  })
  if (next === undefined) return undefined
  const moved = await args.db.orm.public.ActiveAccount.where({
    userId: args.userId,
    provider: args.provider,
    accountId: args.fromAccountId,
  }).updateAndCount({ accountId: next.id })
  if (moved === 1) return next.id
  const pointer = await args.db.orm.public.ActiveAccount.first({
    userId: args.userId,
    provider: args.provider,
  })
  const active = pointer?.accountId
  if (active === undefined || active === args.fromAccountId || args.tried.includes(active))
    return undefined
  return active
}

export const accountRotationFor =
  (args: { userId: string; log?: LogPort | undefined }): AccountRotation =>
  async (rotation) => {
    const next = await rotateActiveAccount({ db, userId: args.userId, ...rotation })
    if (next === undefined) return undefined
    args.log?.warn({
      source: 'runtime.account-rotation',
      message: `rotated ${rotation.provider} from account ${rotation.fromAccountId} to ${next}`,
    })
    return next
  }
