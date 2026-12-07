import { describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { MIGRATIONS_DIRECTORY } from '../migration-graph'

const readJson = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'))

const dbRef = (): object => readJson(join(MIGRATIONS_DIRECTORY, 'refs', 'db.json')) as object

const contractStorageHash = (): unknown => {
  const contract = readJson(join(import.meta.dirname, '..', 'prisma', 'schema', 'contract.json'))
  return Reflect.get(Reflect.get(contract as object, 'storage') as object, 'storageHash')
}

const providedInvariants = (): string[] => {
  const invariants = new Set<string>()
  for (const entry of readdirSync(MIGRATIONS_DIRECTORY, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === 'refs') continue
    const manifest = readJson(join(MIGRATIONS_DIRECTORY, entry.name, 'migration.json')) as {
      providedInvariants: string[]
    }
    for (const invariant of manifest.providedInvariants) invariants.add(invariant)
  }
  return [...invariants].sort()
}

describe('the db migration ref', () => {
  test('points at the emitted contract, so a deploy migrates to what the api expects', () => {
    expect(Reflect.get(dbRef(), 'hash')).toBe(contractStorageHash())
  })

  test('requires every invariant a migration provides, so a fresh database takes each data-only edge', () => {
    expect([...(Reflect.get(dbRef(), 'invariants') as string[])].sort()).toEqual(
      providedInvariants(),
    )
  })
})
