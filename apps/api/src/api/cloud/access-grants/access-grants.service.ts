import { randomUUID } from 'node:crypto'

import { db } from '@dltech/atlas-db'
import {
  EAccessMemberKind,
  type AccessGrant,
  type AccessGrantMove,
  type AccessGrantSave,
  type AccessScope,
} from '@dltech/atlas-wire'
import { Injectable, NotFoundException } from '@nestjs/common'

import { assertGrant, GRANT_NOT_FOUND, withGrantNameConflict } from './access-grant-membership'
import { AccessGrantScopes } from './access-grant-scopes'
import type { GrantFileRow, GrantRow, GrantSecretRow } from './access-grant-tables'

const MEMBER_NOT_FOUND = 'access grant member not found'

const grantOf = (args: {
  row: GrantRow
  secrets: readonly GrantSecretRow[]
  files: readonly GrantFileRow[]
}): AccessGrant => {
  const { row, secrets, files } = args
  return {
    id: row.id,
    name: row.name,
    instruction: row.instruction,
    secrets: secrets
      .filter((secret) => secret.grantId === row.id)
      .map((secret) => ({ name: secret.name, updatedAt: secret.updatedAt.toISOString() }))
      .sort((left, right) => left.name.localeCompare(right.name)),
    files: files
      .filter((file) => file.grantId === row.id)
      .map((file) => ({
        path: file.path,
        mode: file.mode,
        updatedAt: file.updatedAt.toISOString(),
      }))
      .sort((left, right) => left.path.localeCompare(right.path)),
    updatedAt: row.updatedAt.toISOString(),
  }
}

@Injectable()
export class AccessGrantsService {
  constructor(private readonly scopes: AccessGrantScopes) {}

  async list(args: { userId: string; scope: AccessScope }): Promise<AccessGrant[]> {
    const tables = (await this.scopes.tablesOf(args))(db)
    const [rows, secrets, files] = await Promise.all([
      tables.grantsByName(),
      tables.secrets({}).all(),
      tables.files({}).all(),
    ])
    return rows.map((row) => grantOf({ row, secrets, files }))
  }

  async save(args: { userId: string; input: AccessGrantSave }): Promise<{ id: string }> {
    const { id, name, instruction, scope } = args.input
    const tables = (await this.scopes.tablesOf({ userId: args.userId, scope }))(db)
    return withGrantNameConflict(async () => {
      if (id !== undefined) {
        const row = await tables.grants({ id }).update({ name, instruction })
        if (row === null) throw new NotFoundException(GRANT_NOT_FOUND)
        return { id: row.id }
      }
      const created = await tables.createGrant({
        id: `${tables.idPrefix.grant}_${randomUUID()}`,
        name,
        instruction,
      })
      return { id: created.id }
    })
  }

  async remove(args: { userId: string; scope: AccessScope; id: string }): Promise<void> {
    const tables = (await this.scopes.tablesOf(args))(db)
    const removed = await tables.grants({ id: args.id }).deleteAndCount()
    if (removed === 0) throw new NotFoundException(GRANT_NOT_FOUND)
  }

  async moveMember(args: { userId: string; input: AccessGrantMove }): Promise<void> {
    const { member, grantId, scope } = args.input
    const tablesIn = await this.scopes.tablesOf({ userId: args.userId, scope })
    await db.transaction(async (tx) => {
      const tables = tablesIn(tx)
      await assertGrant({ tables, grantId })
      const rows =
        member.kind === EAccessMemberKind.Secret
          ? tables.secrets({ name: member.name })
          : tables.files({ path: member.path })
      const row = await rows.first()
      if (row === null) throw new NotFoundException(MEMBER_NOT_FOUND)
      if (row.grantId === grantId) return
      await rows.update({ grantId })
    })
  }
}
