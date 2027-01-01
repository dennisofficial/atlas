import { useTestDatabase } from '@dltech/atlas-db/testing'
import { ACCESS_GRANT_NAME_MAX, EAccessScope } from '@dltech/atlas-wire'
import type { INestApplication } from '@nestjs/common'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { seedSessionUsers } from '../../../test/web-settings.fake-db'
import { errorMessageOf } from '../session-trpc-test-app'
import { type GrantOwner, type GrantOwners, openGrantOwners } from './access-grant-scopes.fixture'
import { accessGrantApi, buildAccessGrantsApp, savedId } from './access-grants.router.fixture'

const GRANT_NOT_FOUND = 'access grant not found'
const MEMBER_NOT_FOUND = 'access grant member not found'
const NAME_TAKEN = 'a grant with that name already exists'

const SCOPES = [
  {
    kind: EAccessScope.Personal,
    source: EAccessScope.Group,
    ids: { grant: /^uag_/, secret: /^sec_/, file: /^ufm_/ },
  },
  {
    kind: EAccessScope.Group,
    source: EAccessScope.Project,
    ids: { grant: /^gag_/, secret: /^gsec_/, file: /^gfm_/ },
  },
  {
    kind: EAccessScope.Project,
    source: EAccessScope.Personal,
    ids: { grant: /^pag_/, secret: /^psec_/, file: /^pfm_/ },
  },
]

describe.each(SCOPES)('access grants of the $kind scope', ({ kind, source, ids }) => {
  useTestDatabase()
  let app: INestApplication
  let api: ReturnType<typeof accessGrantApi>
  let mine: GrantOwners
  let owner: GrantOwner
  let other: GrantOwner

  const listOf = (of: GrantOwner) => api.list({ scope: of.scope, token: of.token })

  const save = (args: { of: GrantOwner; name: string; id?: string; instruction?: string }) =>
    api.save({
      token: args.of.token,
      input: {
        scope: args.of.scope,
        name: args.name,
        instruction: args.instruction ?? '',
        ...(args.id === undefined ? {} : { id: args.id }),
      },
    })

  const savedGrant = async (args: { of: GrantOwner; name: string }): Promise<string> =>
    savedId((await save(args).expect(200)).body)

  const move = (args: { grantId: string; member: object }) =>
    api.moveMember({ token: owner.token, input: { scope: owner.scope, ...args } })

  beforeEach(async () => {
    await seedSessionUsers()
    app = await buildAccessGrantsApp()
    api = accessGrantApi(app)
    const owners = await openGrantOwners(app)
    mine = owners.mine
    owner = owners.mine[kind]
    other = owners.others[kind]
  })

  afterEach(async () => {
    await app.close()
  })

  it('lists its grants and their members by name, without those of another owner', async () => {
    const zed = await savedGrant({ of: owner, name: 'zed' })
    const alpha = await savedGrant({ of: owner, name: 'alpha' })
    await owner.setSecret({ name: 'Z_TOKEN', grantId: zed }).expect(200)
    await owner.setSecret({ name: 'A_TOKEN', grantId: zed }).expect(200)
    await owner.setFile({ path: '~/z', mode: 0o644, grantId: zed }).expect(200)
    await owner.setFile({ path: '~/a', grantId: zed }).expect(200)
    await other.setSecret({ name: 'THEIRS' }).expect(200)
    const isoOf = (row: { updatedAt: Date } | null) => row?.updatedAt.toISOString() ?? ''

    expect(await listOf(owner)).toEqual([
      {
        id: alpha,
        name: 'alpha',
        instruction: '',
        secrets: [],
        files: [],
        updatedAt: isoOf(await owner.grantRow('alpha')),
      },
      {
        id: zed,
        name: 'zed',
        instruction: '',
        secrets: [
          { name: 'A_TOKEN', updatedAt: isoOf(await owner.secretRow('A_TOKEN')) },
          { name: 'Z_TOKEN', updatedAt: isoOf(await owner.secretRow('Z_TOKEN')) },
        ],
        files: [
          { path: '~/a', mode: 0o600, updatedAt: isoOf(await owner.fileRow('~/a')) },
          { path: '~/z', mode: 0o644, updatedAt: isoOf(await owner.fileRow('~/z')) },
        ],
        updatedAt: isoOf(await owner.grantRow('zed')),
      },
    ])
  })

  it('creates a grant, then renames it under the same id', async () => {
    const id = await savedGrant({ of: owner, name: 'first' })
    expect(id).toMatch(ids.grant)

    const renamed = await save({ of: owner, id, name: 'second', instruction: 'note' }).expect(200)

    expect(savedId(renamed.body)).toBe(id)
    expect(await owner.grantRow('first')).toBeNull()
    expect(await owner.grantRow('second')).toMatchObject({ id, instruction: 'note' })
  })

  it('refuses a taken name for a new grant and for a rename', async () => {
    const id = await savedGrant({ of: owner, name: 'first' })
    await savedGrant({ of: owner, name: 'taken' })
    await savedGrant({ of: other, name: 'free' })

    const created = await save({ of: owner, name: 'taken' }).expect(409)
    const renamed = await save({ of: owner, id, name: 'taken' }).expect(409)

    expect(errorMessageOf(created.body)).toBe(NAME_TAKEN)
    expect(errorMessageOf(renamed.body)).toBe(NAME_TAKEN)
    await save({ of: owner, name: 'free' }).expect(200)
  })

  it('does not find a grant of another owner', async () => {
    const theirs = await savedGrant({ of: other, name: 'theirs' })
    await owner.setSecret({ name: 'A_TOKEN' }).expect(200)
    const own = (await owner.secretRow('A_TOKEN'))?.grantId

    const refusals = [
      await save({ of: owner, id: theirs, name: 'stolen' }).expect(404),
      await api.remove({ token: owner.token, scope: owner.scope, id: theirs }).expect(404),
      await move({ grantId: theirs, member: { kind: 'secret', name: 'A_TOKEN' } }).expect(404),
      await owner.setSecret({ name: 'A_TOKEN', grantId: theirs }).expect(404),
      await owner.setFile({ path: '~/a', grantId: theirs }).expect(404),
    ]

    expect(refusals.map((refusal) => errorMessageOf(refusal.body))).toEqual(
      refusals.map(() => GRANT_NOT_FOUND),
    )
    expect(await other.grantRow('theirs')).toMatchObject({ id: theirs, instruction: '' })
    expect((await owner.secretRow('A_TOKEN'))?.grantId).toBe(own)
    expect(await owner.fileRow('~/a')).toBeNull()
  })

  it('removes one grant with its members and leaves the rest', async () => {
    const gone = await savedGrant({ of: owner, name: 'gone' })
    await owner.setSecret({ name: 'GONE', grantId: gone }).expect(200)
    await owner.setFile({ path: '~/gone', grantId: gone }).expect(200)
    await owner.setSecret({ name: 'KEPT' }).expect(200)

    await api.remove({ token: owner.token, scope: owner.scope, id: gone }).expect(200)

    expect((await listOf(owner)).map((grant) => grant.name)).toEqual(['KEPT'])
    expect(await owner.secretRow('GONE')).toBeNull()
    expect(await owner.fileRow('~/gone')).toBeNull()
  })

  it('moves the named secret and file, and no other member', async () => {
    const target = await savedGrant({ of: owner, name: 'target' })
    for (const of of [owner, other]) {
      await of.setSecret({ name: 'A_TOKEN' }).expect(200)
      await of.setFile({ path: '~/a' }).expect(200)
    }
    await owner.setSecret({ name: 'B_TOKEN' }).expect(200)
    await owner.setFile({ path: '~/b' }).expect(200)

    await move({ grantId: target, member: { kind: 'secret', name: 'A_TOKEN' } }).expect(200)
    await move({ grantId: target, member: { kind: 'file', path: '~/a' } }).expect(200)

    expect((await owner.secretRow('A_TOKEN'))?.grantId).toBe(target)
    expect((await owner.fileRow('~/a'))?.grantId).toBe(target)
    for (const row of [
      await owner.secretRow('B_TOKEN'),
      await owner.fileRow('~/b'),
      await other.secretRow('A_TOKEN'),
      await other.fileRow('~/a'),
    ]) {
      expect(row?.grantId).toBeString()
      expect(row?.grantId).not.toBe(target)
    }
  })

  it('leaves a member untouched when it is already in the grant', async () => {
    const target = await savedGrant({ of: owner, name: 'target' })
    await owner.setSecret({ name: 'A_TOKEN', grantId: target }).expect(200)
    await owner.setFile({ path: '~/a', grantId: target }).expect(200)
    const before = [await owner.secretRow('A_TOKEN'), await owner.fileRow('~/a')]

    await move({ grantId: target, member: { kind: 'secret', name: 'A_TOKEN' } }).expect(200)
    await move({ grantId: target, member: { kind: 'file', path: '~/a' } }).expect(200)

    expect([await owner.secretRow('A_TOKEN'), await owner.fileRow('~/a')]).toEqual(before)
  })

  it('answers that a missing member or grant was not found', async () => {
    const target = await savedGrant({ of: owner, name: 'target' })
    await other.setSecret({ name: 'THEIRS' }).expect(200)
    await other.setFile({ path: '~/theirs' }).expect(200)
    const secret = { kind: 'secret', name: 'THEIRS' }

    const noSecret = await move({ grantId: target, member: secret }).expect(404)
    const noFile = await move({
      grantId: target,
      member: { kind: 'file', path: '~/theirs' },
    }).expect(404)
    const noGrant = await move({ grantId: 'missing', member: secret }).expect(404)

    expect(errorMessageOf(noSecret.body)).toBe(MEMBER_NOT_FOUND)
    expect(errorMessageOf(noFile.body)).toBe(MEMBER_NOT_FOUND)
    expect(errorMessageOf(noGrant.body)).toBe(GRANT_NOT_FOUND)
  })

  it('names the grant of a new member after it, clipped and numbered when taken', async () => {
    const clipped = `~/${'x'.repeat(ACCESS_GRANT_NAME_MAX - 2)}`
    const numbered = `~/${'x'.repeat(ACCESS_GRANT_NAME_MAX - 4)} 2`
    await savedGrant({ of: other, name: clipped })

    await owner.setFile({ path: `${clipped}-one` }).expect(200)
    await owner.setFile({ path: `${clipped}-two` }).expect(200)

    const first = await owner.grantRow(clipped)
    const second = await owner.grantRow(numbered)
    expect(first?.id).toMatch(ids.grant)
    expect(second?.id).toMatch(ids.grant)
    expect(first?.instruction).toBe('')
    expect((await owner.fileRow(`${clipped}-one`))?.grantId).toBe(first?.id ?? '')
    expect((await owner.fileRow(`${clipped}-two`))?.grantId).toBe(second?.id ?? '')
  })

  it('keeps the grant of a member that is set again, unless another one is named', async () => {
    const chosen = await savedGrant({ of: owner, name: 'chosen' })
    const next = await savedGrant({ of: owner, name: 'next' })
    await owner.setSecret({ name: 'A_TOKEN', grantId: chosen }).expect(200)
    await owner.setFile({ path: '~/a', grantId: chosen }).expect(200)

    await owner.setSecret({ name: 'A_TOKEN' }).expect(200)
    await owner.setFile({ path: '~/a' }).expect(200)
    expect((await owner.secretRow('A_TOKEN'))?.grantId).toBe(chosen)
    expect((await owner.fileRow('~/a'))?.grantId).toBe(chosen)

    await owner.setSecret({ name: 'A_TOKEN', grantId: next }).expect(200)
    await owner.setFile({ path: '~/a', grantId: next }).expect(200)
    expect((await owner.secretRow('A_TOKEN'))?.grantId).toBe(next)
    expect((await owner.fileRow('~/a'))?.grantId).toBe(next)
    expect((await listOf(owner)).map((grant) => grant.name)).toEqual(['chosen', 'next'])
  })

  it('receives a grant of another scope under ids of its own', async () => {
    const from = mine[source]
    const moved = savedId((await save({ of: from, name: 'npm', instruction: 'use it' })).body)
    await from.setSecret({ name: 'NPM_TOKEN', grantId: moved }).expect(200)
    await from.setFile({ path: '~/.npmrc', mode: 0o644, grantId: moved }).expect(200)
    await from.setSecret({ name: 'STAYS' }).expect(200)

    const answer = await api
      .moveGrant({ input: { scope: from.scope, id: moved, target: owner.scope } })
      .expect(200)

    const grant = await owner.grantRow('npm')
    expect(savedId(answer.body)).toBe(grant?.id ?? '')
    expect(grant?.id).toMatch(ids.grant)
    expect(grant?.instruction).toBe('use it')
    expect(await owner.secretRow('NPM_TOKEN')).toMatchObject({
      id: expect.stringMatching(ids.secret),
      grantId: grant?.id,
    })
    expect(await owner.fileRow('~/.npmrc')).toMatchObject({
      id: expect.stringMatching(ids.file),
      grantId: grant?.id,
      mode: 0o644,
    })
    expect((await listOf(from)).map((left) => left.name)).toEqual(['STAYS'])
  })
})
