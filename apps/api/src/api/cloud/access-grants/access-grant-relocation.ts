import { randomUUID } from 'node:crypto'

import { db } from '@dltech/atlas-db'
import { EAccessScope, type AccessGrantRelocate, type AccessScope } from '@dltech/atlas-wire'
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'

import { GRANT_NOT_FOUND, withGrantNameConflict } from './access-grant-membership'
import { AccessGrantScopes } from './access-grant-scopes'
import type { AccessGrantTables, GrantFileRow, GrantSecretRow } from './access-grant-tables'

const GRANT_NAME_TAKEN = 'a grant with that name already exists there'

type Members = { secrets: readonly GrantSecretRow[]; files: readonly GrantFileRow[] }

const scopeKeyOf = (scope: AccessScope): string => {
  if (scope.kind === EAccessScope.Personal) return EAccessScope.Personal
  if (scope.kind === EAccessScope.Group) return `${scope.kind}:${scope.groupId}`
  return `${scope.kind}:${scope.projectId}`
}

const membersOf = async (args: {
  tables: AccessGrantTables
  grantId: string
}): Promise<Members> => {
  const { tables, grantId } = args
  const [secrets, files] = await Promise.all([
    tables.secrets({ grantId }).all(),
    tables.files({ grantId }).all(),
  ])
  return { secrets, files }
}

const clashesOf = async (args: {
  members: Members
  tables: AccessGrantTables
}): Promise<readonly string[]> => {
  const { members, tables } = args
  const [secrets, files] = await Promise.all([tables.secretNames(), tables.filePaths()])
  const secretNames = new Set(secrets.map((row) => row.name))
  const filePaths = new Set(files.map((row) => row.path))
  return [
    ...members.secrets.map((row) => row.name).filter((name) => secretNames.has(name)),
    ...members.files.map((row) => row.path).filter((path) => filePaths.has(path)),
  ]
}

const badPathsOf = (args: { members: Members; tables: AccessGrantTables }): readonly string[] =>
  args.members.files.flatMap(({ path }) => {
    const problem = args.tables.pathProblem(path)
    return problem === null ? [] : [`${path} (${problem})`]
  })

const addMembers = async (args: {
  members: Members
  tables: AccessGrantTables
  grantId: string
}): Promise<void> => {
  const { members, tables, grantId } = args
  for (const { name, sealedValue } of members.secrets) {
    const id = `${tables.idPrefix.secret}_${randomUUID()}`
    await tables.createSecret({ id, grantId, name, sealedValue })
  }
  for (const { path, sealedContents, mode } of members.files) {
    const id = `${tables.idPrefix.file}_${randomUUID()}`
    await tables.createFile({ id, grantId, path, sealedContents, mode })
  }
}

@Injectable()
export class RelocateAccessGrantsService {
  constructor(private readonly scopes: AccessGrantScopes) {}

  async move(args: { userId: string; input: AccessGrantRelocate }): Promise<{ id: string }> {
    const { scope, target, id } = args.input
    const sourceIn = await this.scopes.tablesOf({ userId: args.userId, scope })
    const destinationIn = await this.scopes.tablesOf({ userId: args.userId, scope: target })
    if (scopeKeyOf(scope) === scopeKeyOf(target)) {
      throw new BadRequestException('the grant is already in that layer')
    }
    return db.transaction(async (tx) => {
      const source = sourceIn(tx)
      const destination = destinationIn(tx)
      const grant = await source.grants({ id }).first()
      if (grant === null) throw new NotFoundException(GRANT_NOT_FOUND)
      const clash = await destination.grants({ name: grant.name }).first()
      if (clash !== null) throw new ConflictException(GRANT_NAME_TAKEN)
      const members = await membersOf({ tables: source, grantId: grant.id })
      const clashes = await clashesOf({ members, tables: destination })
      if (clashes.length > 0) {
        throw new ConflictException(`that layer already has ${clashes.join(', ')}`)
      }
      const badPaths = badPathsOf({ members, tables: destination })
      if (badPaths.length > 0) {
        throw new BadRequestException(`these file paths cannot move there: ${badPaths.join(', ')}`)
      }
      const created = await withGrantNameConflict(() =>
        destination.createGrant({
          id: `${destination.idPrefix.grant}_${randomUUID()}`,
          name: grant.name,
          instruction: grant.instruction,
        }),
      )
      await addMembers({ members, tables: destination, grantId: created.id })
      await source.grants({ id: grant.id }).deleteAndCount()
      return { id: created.id }
    })
  }
}
