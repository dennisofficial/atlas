import { useTestDatabase } from '@dltech/atlas-db/testing'
import { EAccessScope } from '@dltech/atlas-wire'
import type { INestApplication } from '@nestjs/common'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { seedSessionUsers } from '../../../test/web-settings.fake-db'
import { errorMessageOf } from '../session-trpc-test-app'
import { type GrantOwner, openGrantOwners } from './access-grant-scopes.fixture'
import { accessGrantApi, buildAccessGrantsApp, savedId } from './access-grants.router.fixture'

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

describe.each(SCOPES)('a grant moved from $source to $kind', ({ kind, source, ids }) => {
  useTestDatabase()
  let app: INestApplication
  let api: ReturnType<typeof accessGrantApi>
  let from: GrantOwner
  let to: GrantOwner
  let moved: string

  const relocate = (id: string) =>
    api.moveGrant({ input: { scope: from.scope, id, target: to.scope } })

  const membersOf = async (owner: GrantOwner) =>
    (await api.list({ scope: owner.scope })).map((grant) => ({
      name: grant.name,
      secrets: grant.secrets.map((secret) => secret.name),
      files: grant.files.map((file) => file.path),
    }))

  beforeEach(async () => {
    await seedSessionUsers()
    app = await buildAccessGrantsApp()
    api = accessGrantApi(app)
    const { mine } = await openGrantOwners(app)
    from = mine[source]
    to = mine[kind]
    const saved = await api
      .save({ input: { scope: from.scope, name: 'npm', instruction: 'use it' } })
      .expect(200)
    moved = savedId(saved.body)
    await from.setSecret({ name: 'NPM_TOKEN', grantId: moved }).expect(200)
    await from.setFile({ path: '~/.npmrc', mode: 0o644, grantId: moved }).expect(200)
  })

  afterEach(async () => {
    await app.close()
  })

  it('gets ids of the new scope and takes only its own members', async () => {
    await from.setSecret({ name: 'STAYS' }).expect(200)
    await from.setFile({ path: '~/stays' }).expect(200)

    const answer = await relocate(moved).expect(200)

    const grant = await to.grantRow('npm')
    expect(savedId(answer.body)).toBe(grant?.id ?? '')
    expect(grant?.id).toMatch(ids.grant)
    expect(grant?.instruction).toBe('use it')
    expect(await to.secretRow('NPM_TOKEN')).toMatchObject({
      id: expect.stringMatching(ids.secret),
      grantId: grant?.id,
    })
    expect(await to.fileRow('~/.npmrc')).toMatchObject({
      id: expect.stringMatching(ids.file),
      grantId: grant?.id,
      mode: 0o644,
    })
    expect(await membersOf(to)).toEqual([
      { name: 'npm', secrets: ['NPM_TOKEN'], files: ['~/.npmrc'] },
    ])
    expect(await membersOf(from)).toEqual([
      { name: 'STAYS', secrets: ['STAYS'], files: [] },
      { name: '~/stays', secrets: [], files: ['~/stays'] },
    ])
  })

  it('is refused when the new scope already has one of its secrets or files', async () => {
    await to.setSecret({ name: 'NPM_TOKEN' }).expect(200)
    await to.setFile({ path: '~/.npmrc' }).expect(200)

    const refused = await relocate(moved).expect(409)

    expect(errorMessageOf(refused.body)).toBe('that layer already has NPM_TOKEN, ~/.npmrc')
    expect(await to.grantRow('npm')).toBeNull()
    expect(await membersOf(from)).toEqual([
      { name: 'npm', secrets: ['NPM_TOKEN'], files: ['~/.npmrc'] },
    ])
  })

  it('is not found under an unknown id', async () => {
    const refused = await relocate('missing').expect(404)

    expect(errorMessageOf(refused.body)).toBe('access grant not found')
    expect(await membersOf(to)).toEqual([])
  })
})
