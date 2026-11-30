import type { Db } from '@dltech/atlas-db'

import { lazyDbOf, type DatabaseSource } from './session-data'

const TREE = 'instructions'

const PATH = '.atlas/ATLAS.md'

export type InstructionsPort = {
  personal(sessionId: string): Promise<string | null>
  group(sessionId: string): Promise<string | null>
  project(sessionId: string): Promise<string | null>
}

const liveTextOf = (content: string | null | undefined): string | null => {
  if (content === null || content === undefined) return null
  return content.trim() === '' ? null : content
}

const personalOf = async (args: { db: Db; sessionId: string }): Promise<string | null> => {
  const session = await args.db.orm.public.Session.first({ id: args.sessionId })
  if (session === null || session === undefined) return null
  const file = await args.db.orm.public.UserFile.first({
    userId: session.userId,
    tree: TREE,
    path: PATH,
  })
  if (file === null || file === undefined) return null
  if (file.tombstonedAt !== null && file.tombstonedAt !== undefined) return null
  if (file.content === null || file.content === undefined) return null
  const text = Buffer.from(file.content).toString('utf8')
  return text.trim() === '' ? null : text
}

const groupOf = async (args: { db: Db; sessionId: string }): Promise<string | null> => {
  const session = await args.db.orm.public.Session.first({ id: args.sessionId })
  if (session === null || session === undefined) return null
  if (session.projectId === null) return null
  const project = await args.db.orm.public.Project.where({ id: session.projectId })
    .select('groupId')
    .first()
  if (project?.groupId === null || project?.groupId === undefined) return null
  const instruction = await args.db.orm.public.GroupInstruction.first({
    groupId: project.groupId,
  })
  return liveTextOf(instruction?.content)
}

const projectOf = async (args: { db: Db; sessionId: string }): Promise<string | null> => {
  const session = await args.db.orm.public.Session.first({ id: args.sessionId })
  if (session === null || session === undefined) return null
  if (session.projectId === null) return null
  const instruction = await args.db.orm.public.ProjectInstruction.first({
    projectId: session.projectId,
  })
  return liveTextOf(instruction?.content)
}

export const instructionsPort = (source: DatabaseSource): InstructionsPort => {
  const database = lazyDbOf(source)

  return {
    personal: async (sessionId) => await personalOf({ db: database(), sessionId }),
    group: async (sessionId) => await groupOf({ db: database(), sessionId }),
    project: async (sessionId) => await projectOf({ db: database(), sessionId }),
  }
}
