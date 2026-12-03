import type { Db } from '@dltech/atlas-db'
import type { ThreadOwner } from '@dltech/atlas-control/postgres'
import type { PodControlClient } from '@dltech/atlas-host'
import {
  MemoryEditRefusedError,
  MemoryInvalidError,
  MemoryNotFoundError,
  MemoryStaleRevisionError,
  editMemory,
  getMemory,
  listMemories,
  putMemory,
  removeMemory,
} from '@dltech/atlas-memory'
import type { MemoryScope } from '@dltech/atlas-plugin-sdk'

import { receiptOf } from './control-receipt'

const refused = (failure: unknown): never => {
  if (
    failure instanceof MemoryInvalidError ||
    failure instanceof MemoryNotFoundError ||
    failure instanceof MemoryStaleRevisionError ||
    failure instanceof MemoryEditRefusedError
  ) {
    throw new Error(failure.message)
  }
  throw failure
}

const projectFor = (args: {
  scope: MemoryScope
  project: string | null
  name: string
}): string | undefined => {
  if (args.scope !== 'project') return undefined
  if (args.project === null) {
    throw new Error('this session has no GitHub repository, so only global memory is available')
  }
  return args.project
}

const groupFor = (args: { scope: MemoryScope; groupId: string | null }): string | undefined => {
  if (args.scope !== 'group') return undefined
  if (args.groupId === null) {
    throw new Error(
      'this session has no project group, so only global and project memory is available',
    )
  }
  return args.groupId
}

const groupNameOf = async (args: { db: Db; groupId: string | null }): Promise<string | null> => {
  if (args.groupId === null) return null
  const group = await args.db.orm.public.ProjectGroup.where({ id: args.groupId })
    .select('name')
    .first()
  return group?.name ?? null
}

export const localMemoryOf = (args: {
  db: Db
  ownerOf: (threadId: string) => Promise<ThreadOwner>
}): PodControlClient['memory'] => {
  const addressOf = async (call: {
    threadId: string
    scope: MemoryScope
    name: string
  }): Promise<{
    userId: string
    key: {
      scope: MemoryScope
      project: string | undefined
      groupId: string | undefined
      name: string
    }
  }> => {
    const owner = await args.ownerOf(call.threadId)
    return {
      userId: owner.userId,
      key: {
        scope: call.scope,
        project: projectFor({
          scope: call.scope,
          project: owner.project,
          name: call.name,
        }),
        groupId: groupFor({ scope: call.scope, groupId: owner.groupId }),
        name: call.name,
      },
    }
  }

  return {
    list: async ({ threadId }) => {
      const owner = await args.ownerOf(threadId)
      try {
        const [group, memories] = await Promise.all([
          groupNameOf({ db: args.db, groupId: owner.groupId }),
          listMemories({
            db: args.db,
            userId: owner.userId,
            project: owner.project ?? undefined,
            groupId: owner.groupId ?? undefined,
          }),
        ])
        return { project: owner.project, group, memories }
      } catch (failure) {
        return refused(failure)
      }
    },
    read: async (call) => {
      const { userId, key } = await addressOf(call)
      try {
        return await getMemory({ db: args.db, userId, ...key })
      } catch (failure) {
        if (failure instanceof MemoryNotFoundError) return null
        return refused(failure)
      }
    },
    write: async (call) => {
      const { userId, key } = await addressOf(call)
      try {
        return await putMemory({
          db: args.db,
          userId,
          ...key,
          description: call.description,
          type: call.type,
          body: call.body,
        })
      } catch (failure) {
        return refused(failure)
      }
    },
    edit: async (call) => {
      const { userId, key } = await addressOf(call)
      const step = receiptOf(call)
      try {
        return await editMemory({
          db: args.db,
          userId,
          ...key,
          old: call.old,
          replacement: call.new,
          revision: call.revision,
          ...(step === undefined ? {} : { step }),
        })
      } catch (failure) {
        return refused(failure)
      }
    },
    remove: async (call) => {
      const { userId, key } = await addressOf(call)
      try {
        await removeMemory({ db: args.db, userId, ...key })
        return true
      } catch (failure) {
        if (failure instanceof MemoryNotFoundError) return false
        return refused(failure)
      }
    },
  }
}
