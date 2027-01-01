import type { Db } from '@dltech/atlas-db'

export const sessionOfThreadOf = async (args: { db: Db; threadId: string }) => {
  const main = await args.db.orm.public.Session.where({ mainThreadId: args.threadId })
    .select('id', 'userId', 'projectId', 'routineId')
    .first()
  if (main !== null) return main
  const thread = await args.db.orm.public.Thread.where({ id: args.threadId })
    .select('sessionId')
    .first()
  if (thread === null) throw new Error(`unknown thread ${args.threadId}`)
  const session = await args.db.orm.public.Session.where({ id: thread.sessionId })
    .select('id', 'userId', 'projectId', 'routineId')
    .first()
  if (session === null) throw new Error(`unknown thread ${args.threadId}`)
  return session
}
