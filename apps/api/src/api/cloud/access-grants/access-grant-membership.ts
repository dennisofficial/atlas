import { randomUUID } from 'node:crypto'

import { isUniqueViolation } from '@dltech/atlas-db'
import { ACCESS_GRANT_NAME_MAX } from '@dltech/atlas-wire'
import { ConflictException, NotFoundException } from '@nestjs/common'

import type { AccessGrantTables } from './access-grant-tables'

export const GRANT_NOT_FOUND = 'access grant not found'
const GRANT_NAME_TAKEN = 'a grant with that name already exists'

export const withGrantNameConflict = async <T>(run: () => Promise<T>): Promise<T> => {
  try {
    return await run()
  } catch (error) {
    if (!isUniqueViolation(error)) throw error
    throw new ConflictException(GRANT_NAME_TAKEN)
  }
}

export const assertGrant = async (args: {
  tables: AccessGrantTables
  grantId: string
}): Promise<void> => {
  const row = await args.tables.grants({ id: args.grantId }).first()
  if (row === null) throw new NotFoundException(GRANT_NOT_FOUND)
}

const suffixedName = (args: { base: string; counter: number }): string => {
  if (args.counter === 1) return args.base
  const suffix = ` ${args.counter}`
  return `${args.base.slice(0, ACCESS_GRANT_NAME_MAX - suffix.length)}${suffix}`
}

const grantNameOf = (args: { taken: readonly string[]; label: string }): string => {
  const taken = new Set(args.taken)
  const base = args.label.trim().slice(0, ACCESS_GRANT_NAME_MAX) || 'grant'
  let counter = 1
  while (taken.has(suffixedName({ base, counter }))) counter += 1
  return suffixedName({ base, counter })
}

const createGrantNamedAfter = async (args: {
  tables: AccessGrantTables
  label: string
}): Promise<string> => {
  const { tables, label } = args
  const taken = (await tables.grantNames()).map((row) => row.name)
  const row = await tables.ensureGrant({
    id: `${tables.idPrefix.grant}_${randomUUID()}`,
    name: grantNameOf({ taken, label }),
    instruction: '',
  })
  return row.id
}

export const resolveGrantId = async (args: {
  tables: AccessGrantTables
  requestedGrantId: string | undefined
  existingGrantId: string | null
  label: string
}): Promise<string> => {
  const { tables, requestedGrantId, existingGrantId, label } = args
  if (requestedGrantId !== undefined) {
    await assertGrant({ tables, grantId: requestedGrantId })
    return requestedGrantId
  }
  if (existingGrantId !== null) return existingGrantId
  return createGrantNamedAfter({ tables, label })
}
