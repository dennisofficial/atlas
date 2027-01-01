import type { Db } from '@dltech/atlas-db'
import { fileMountPathProblem, personalFileMountPathProblem } from '@dltech/atlas-wire/web'

export type GrantRow = { id: string; name: string; instruction: string; updatedAt: Date }

export type GrantSecretRow = {
  name: string
  sealedValue: string
  grantId: string
  updatedAt: Date
}

export type GrantFileRow = {
  path: string
  sealedContents: string
  mode: number
  grantId: string
  updatedAt: Date
}

type Rows<Row, Patch> = {
  first(): Promise<Row | null>
  all(): PromiseLike<Row[]>
  update(patch: Patch): Promise<Row | null>
  deleteAndCount(): Promise<number>
}

type GrantPatch = { name: string; instruction: string }
type MemberPatch = { grantId: string }

type NewGrant = { id: string; name: string; instruction: string }
type NewSecret = { id: string; grantId: string; name: string; sealedValue: string }
type NewFile = { id: string; grantId: string; path: string; sealedContents: string; mode: number }

export type AccessGrantTables = {
  idPrefix: { grant: string; secret: string; file: string }
  pathProblem: (path: string) => string | null
  grants: (where: { id?: string; name?: string }) => Rows<GrantRow, GrantPatch>
  secrets: (where: { name?: string; grantId?: string }) => Rows<GrantSecretRow, MemberPatch>
  files: (where: { path?: string; grantId?: string }) => Rows<GrantFileRow, MemberPatch>
  grantsByName: () => PromiseLike<GrantRow[]>
  grantNames: () => PromiseLike<{ name: string }[]>
  secretNames: () => PromiseLike<{ name: string }[]>
  filePaths: () => PromiseLike<{ path: string }[]>
  createGrant: (row: NewGrant) => Promise<{ id: string }>
  ensureGrant: (row: NewGrant) => Promise<{ id: string }>
  createSecret: (row: NewSecret) => Promise<unknown>
  createFile: (row: NewFile) => Promise<unknown>
}

export type AccessGrantTablesIn = (connection: Pick<Db, 'orm'>) => AccessGrantTables

export const personalGrantTables =
  (userId: string): AccessGrantTablesIn =>
  ({ orm }) => {
    const { UserAccessGrant: grants, UserSecret: secrets, UserFileMount: files } = orm.public
    return {
      idPrefix: { grant: 'uag', secret: 'sec', file: 'ufm' },
      pathProblem: personalFileMountPathProblem,
      grants: (where) => grants.where({ ...where, userId }),
      secrets: (where) => secrets.where({ ...where, userId }),
      files: (where) => files.where({ ...where, userId }),
      grantsByName: () =>
        grants
          .where({ userId })
          .orderBy((row) => row.name.asc())
          .all(),
      grantNames: () => grants.where({ userId }).select('name').all(),
      secretNames: () => secrets.where({ userId }).select('name').all(),
      filePaths: () => files.where({ userId }).select('path').all(),
      createGrant: (row) => grants.create({ ...row, userId }),
      ensureGrant: (row) =>
        grants.upsert({
          conflictOn: { userId, name: row.name },
          create: { ...row, userId },
          update: { name: row.name },
        }),
      createSecret: (row) => secrets.create({ ...row, userId }),
      createFile: (row) => files.create({ ...row, userId }),
    }
  }

export const groupGrantTables =
  (groupId: string): AccessGrantTablesIn =>
  ({ orm }) => {
    const { GroupAccessGrant: grants, GroupSecret: secrets, GroupFileMount: files } = orm.public
    return {
      idPrefix: { grant: 'gag', secret: 'gsec', file: 'gfm' },
      pathProblem: fileMountPathProblem,
      grants: (where) => grants.where({ ...where, groupId }),
      secrets: (where) => secrets.where({ ...where, groupId }),
      files: (where) => files.where({ ...where, groupId }),
      grantsByName: () =>
        grants
          .where({ groupId })
          .orderBy((row) => row.name.asc())
          .all(),
      grantNames: () => grants.where({ groupId }).select('name').all(),
      secretNames: () => secrets.where({ groupId }).select('name').all(),
      filePaths: () => files.where({ groupId }).select('path').all(),
      createGrant: (row) => grants.create({ ...row, groupId }),
      ensureGrant: (row) =>
        grants.upsert({
          conflictOn: { groupId, name: row.name },
          create: { ...row, groupId },
          update: { name: row.name },
        }),
      createSecret: (row) => secrets.create({ ...row, groupId }),
      createFile: (row) => files.create({ ...row, groupId }),
    }
  }

export const projectGrantTables =
  (projectId: string): AccessGrantTablesIn =>
  ({ orm }) => {
    const {
      ProjectAccessGrant: grants,
      ProjectSecret: secrets,
      ProjectFileMount: files,
    } = orm.public
    return {
      idPrefix: { grant: 'pag', secret: 'psec', file: 'pfm' },
      pathProblem: fileMountPathProblem,
      grants: (where) => grants.where({ ...where, projectId }),
      secrets: (where) => secrets.where({ ...where, projectId }),
      files: (where) => files.where({ ...where, projectId }),
      grantsByName: () =>
        grants
          .where({ projectId })
          .orderBy((row) => row.name.asc())
          .all(),
      grantNames: () => grants.where({ projectId }).select('name').all(),
      secretNames: () => secrets.where({ projectId }).select('name').all(),
      filePaths: () => files.where({ projectId }).select('path').all(),
      createGrant: (row) => grants.create({ ...row, projectId }),
      ensureGrant: (row) =>
        grants.upsert({
          conflictOn: { projectId, name: row.name },
          create: { ...row, projectId },
          update: { name: row.name },
        }),
      createSecret: (row) => secrets.create({ ...row, projectId }),
      createFile: (row) => files.create({ ...row, projectId }),
    }
  }
