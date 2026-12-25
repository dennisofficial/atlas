import { isUniqueViolation, type Db } from '@dltech/atlas-db'

export type McpServerOwner = { userId: string } | { groupId: string } | { projectId: string }

export enum EMcpServerMove {
  Moved = 'moved',
  Missing = 'missing',
  NameTaken = 'name-taken',
  SameOwner = 'same-owner',
}

const UNOWNED = { userId: null, groupId: null, projectId: null } as const

const ownerKeyOf = (owner: McpServerOwner): string => Object.entries(owner).join()

export const moveMcpServer = async (args: {
  db: Pick<Db, 'orm'>
  from: McpServerOwner
  to: McpServerOwner
  name: string
}): Promise<EMcpServerMove> => {
  if (ownerKeyOf(args.from) === ownerKeyOf(args.to)) return EMcpServerMove.SameOwner
  try {
    const moved = await args.db.orm.public.McpServer.where({
      ...args.from,
      name: args.name,
    }).updateAndCount({ ...UNOWNED, ...args.to })
    return moved === 0 ? EMcpServerMove.Missing : EMcpServerMove.Moved
  } catch (error) {
    if (isUniqueViolation(error)) return EMcpServerMove.NameTaken
    throw error
  }
}
