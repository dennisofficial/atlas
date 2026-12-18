import { describe, expect, it } from 'bun:test'
import { useTestDatabase } from '@dltech/atlas-db/testing'

import { skillFileBytesOf, skillFilesOf, skillFrontmattersOf, skillTextOf } from '../skill-body'
import { seedGroup, seedOwner, seedSkill } from './config-reader.fixture'

const testDb = useTestDatabase()
const OWNER = { userId: 'user-1', projectId: 'proj-1', groupId: null }

const seedFile = async (args: {
  db: ReturnType<typeof testDb>['db']
  skillId: string
  path: string
  text: string
  isText?: boolean
}): Promise<void> => {
  const isText = args.isText ?? true
  await args.db.orm.public.SkillFile.create({
    skillId: args.skillId,
    path: args.path,
    revision: 1,
    contentHash: `h-${args.path}`,
    content: Buffer.from(args.text),
    isText,
    size: Buffer.byteLength(args.text),
  })
}

const skillIdOf = async (args: {
  db: ReturnType<typeof testDb>['db']
  name: string
}): Promise<string> => {
  const skill = await args.db.orm.public.Skill.first({ userId: 'user-1', name: args.name })
  if (skill === null || skill === undefined) throw new Error('the fixture seeded no skill')
  return skill.id
}

describe('skillTextOf', () => {
  it('reads the SKILL.md body of a user skill and of a project skill', async () => {
    const { db } = testDb()
    await seedOwner(db)
    await seedSkill({ db, name: 'alpha', scope: 'user' })
    await seedSkill({ db, name: 'beta', scope: 'project' })

    expect(await skillTextOf({ db, owner: OWNER, scope: 'user', name: 'alpha' })).toMatchObject({
      text: 'body',
      revision: 1,
    })
    expect(await skillTextOf({ db, owner: OWNER, scope: 'project', name: 'beta' })).toMatchObject({
      text: 'body',
      revision: 1,
    })
  })

  it('reads a group skill by group scope and lists it beside the user and project rows', async () => {
    const { db } = testDb()
    await seedOwner(db)
    await seedGroup(db)
    await seedSkill({ db, name: 'gamma', scope: 'group' })

    const owner = { userId: 'user-1', projectId: 'proj-1', groupId: 'grp-1' }
    expect(await skillTextOf({ db, owner, scope: 'group', name: 'gamma' })).toMatchObject({
      text: 'body',
      revision: 1,
    })
    const texts = await skillFrontmattersOf({ db, owner })
    expect(texts.map((text) => [text.scope, text.name])).toEqual([['group', 'gamma']])
  })

  it('reads one bundled file by path and matches the entry name case-insensitively', async () => {
    const { db } = testDb()
    await seedOwner(db)
    await seedSkill({ db, name: 'alpha', scope: 'user' })
    const skill = await db.orm.public.Skill.first({ userId: 'user-1', name: 'alpha' })
    if (skill === null || skill === undefined) throw new Error('the fixture seeded no skill')
    await seedFile({ db, skillId: skill.id, path: 'references/one.md', text: 'one' })

    expect(
      await skillTextOf({
        db,
        owner: OWNER,
        scope: 'user',
        name: 'alpha',
        path: 'references/one.md',
      }),
    ).toMatchObject({ text: 'one', revision: 1 })
    expect(
      await skillTextOf({ db, owner: OWNER, scope: 'user', name: 'alpha', path: 'skill.md' }),
    ).toMatchObject({ text: 'body', revision: 1 })
  })

  it('reads the SKILL.md text of every user and project skill in one pass', async () => {
    const { db } = testDb()
    await seedOwner(db)
    await seedSkill({ db, name: 'alpha', scope: 'user' })
    await seedSkill({ db, name: 'beta', scope: 'project' })

    const texts = await skillFrontmattersOf({ db, owner: OWNER })
    expect(texts.map((one) => `${one.scope}:${one.name}`).sort()).toEqual([
      'project:beta',
      'user:alpha',
    ])
    expect(texts.every((one) => one.text === 'body')).toBe(true)
  })

  it('reads the exact SKILL.md entry of every skill and skips a skill that has none', async () => {
    const { db } = testDb()
    await seedOwner(db)
    await seedSkill({ db, name: 'lower', scope: 'user', entryPath: 'skill.md' })
    const bare = await db.orm.public.Skill.create({
      name: 'bare',
      description: 'bare description',
      userId: 'user-1',
    })
    await seedFile({ db, skillId: bare.id, path: 'references/one.md', text: 'one' })
    await seedSkill({ db, name: 'gamma', scope: 'user' })
    await seedSkill({ db, name: 'delta', scope: 'project', entryPath: 'Skill.Md' })

    expect(await skillTextOf({ db, owner: OWNER, scope: 'user', name: 'lower' })).toMatchObject({
      text: 'body',
      revision: 1,
      hash: 'h',
    })
    const texts = await skillFrontmattersOf({ db, owner: OWNER })
    expect(texts.map((one) => `${one.scope}:${one.name}`)).toEqual(['user:gamma'])
    expect(texts.every((one) => one.text === 'body')).toBe(true)
  })

  it('matches a custom path literally, so _ and % select only that file', async () => {
    const { db } = testDb()
    await seedOwner(db)
    await seedSkill({ db, name: 'alpha', scope: 'user' })
    const skill = await db.orm.public.Skill.first({ userId: 'user-1', name: 'alpha' })
    if (skill === null || skill === undefined) throw new Error('the fixture seeded no skill')
    await seedFile({ db, skillId: skill.id, path: 'refs/one_two.md', text: 'underscore' })
    await seedFile({ db, skillId: skill.id, path: 'refs/oneXtwo.md', text: 'star' })
    await seedFile({ db, skillId: skill.id, path: 'refs/50%.md', text: 'percent' })
    await seedFile({ db, skillId: skill.id, path: 'refs/50X.md', text: 'other' })

    expect(
      await skillTextOf({
        db,
        owner: OWNER,
        scope: 'user',
        name: 'alpha',
        path: 'refs/one_two.md',
      }),
    ).toMatchObject({ text: 'underscore' })
    expect(
      await skillTextOf({
        db,
        owner: OWNER,
        scope: 'user',
        name: 'alpha',
        path: 'refs/50%.md',
      }),
    ).toMatchObject({ text: 'percent' })
    expect(
      await skillTextOf({
        db,
        owner: OWNER,
        scope: 'user',
        name: 'alpha',
        path: 'refs/oneXtwo.md',
      }),
    ).toMatchObject({ text: 'star' })
    expect(
      await skillTextOf({ db, owner: OWNER, scope: 'user', name: 'alpha', path: 'refs/50.md' }),
    ).toBeNull()
  })

  it('prefers an exact path match and refuses an ambiguous case-insensitive one', async () => {
    const { db } = testDb()
    await seedOwner(db)
    await seedSkill({ db, name: 'alpha', scope: 'user' })
    const skill = await db.orm.public.Skill.first({ userId: 'user-1', name: 'alpha' })
    if (skill === null || skill === undefined) throw new Error('the fixture seeded no skill')
    await seedFile({ db, skillId: skill.id, path: 'refs/One.md', text: 'upper' })
    await seedFile({ db, skillId: skill.id, path: 'refs/one.md', text: 'lower' })

    expect(
      await skillTextOf({
        db,
        owner: OWNER,
        scope: 'user',
        name: 'alpha',
        path: 'refs/one.md',
      }),
    ).toMatchObject({ text: 'lower' })
    expect(
      await skillTextOf({
        db,
        owner: OWNER,
        scope: 'user',
        name: 'alpha',
        path: 'refs/ONE.MD',
      }),
    ).toBeNull()
  })

  it('answers null for an unknown skill, an unknown file, and the other scope', async () => {
    const { db } = testDb()
    await seedOwner(db)
    await seedSkill({ db, name: 'alpha', scope: 'user' })

    expect(await skillTextOf({ db, owner: OWNER, scope: 'user', name: 'missing' })).toBeNull()
    expect(
      await skillTextOf({ db, owner: OWNER, scope: 'user', name: 'alpha', path: 'nope.md' }),
    ).toBeNull()
    expect(await skillTextOf({ db, owner: OWNER, scope: 'project', name: 'alpha' })).toBeNull()
  })
})

describe('skillFilesOf', () => {
  it('lists each row of a skill with its kind, size and path order', async () => {
    const { db } = testDb()
    await seedOwner(db)
    await seedSkill({ db, name: 'alpha', scope: 'user' })
    const skillId = await skillIdOf({ db, name: 'alpha' })
    await seedFile({ db, skillId, path: 'references/one.md', text: 'one' })
    await seedFile({
      db,
      skillId,
      path: 'assets/logo.png',
      text: 'not really a png',
      isText: false,
    })

    const files = await skillFilesOf({ db, owner: OWNER, scope: 'user', name: 'alpha' })
    expect(files).toEqual([
      { path: 'SKILL.md', isText: true, sizeBytes: 4 },
      { path: 'assets/logo.png', isText: false, sizeBytes: 16 },
      { path: 'references/one.md', isText: true, sizeBytes: 3 },
    ])
  })

  it('answers an empty list for an unknown skill and for a scope the owner lacks', async () => {
    const { db } = testDb()
    await seedOwner(db)
    await seedSkill({ db, name: 'alpha', scope: 'user' })

    expect(await skillFilesOf({ db, owner: OWNER, scope: 'user', name: 'nope' })).toEqual([])
    expect(await skillFilesOf({ db, owner: OWNER, scope: 'group', name: 'alpha' })).toEqual([])
  })
})

describe('skillFileBytesOf', () => {
  it('returns the bytes of a binary row undecoded, with its kind', async () => {
    const { db } = testDb()
    await seedOwner(db)
    await seedSkill({ db, name: 'alpha', scope: 'user' })
    const skillId = await skillIdOf({ db, name: 'alpha' })
    await seedFile({
      db,
      skillId,
      path: 'assets/data.bin',
      text: '\u00ff\u00fe\u0000\u0001',
      isText: false,
    })

    const found = await skillFileBytesOf({
      db,
      owner: OWNER,
      scope: 'user',
      name: 'alpha',
      path: 'assets/data.bin',
    })
    expect(found?.isText).toBe(false)
    expect(Array.from(found?.bytes ?? [])).toEqual([0xc3, 0xbf, 0xc3, 0xbe, 0x00, 0x01])
    expect(found?.revision).toBe(1)
  })

  it('answers null for a missing file and a missing skill', async () => {
    const { db } = testDb()
    await seedOwner(db)
    await seedSkill({ db, name: 'alpha', scope: 'user' })

    expect(
      await skillFileBytesOf({
        db,
        owner: OWNER,
        scope: 'user',
        name: 'alpha',
        path: 'nope.md',
      }),
    ).toBeNull()
    expect(
      await skillFileBytesOf({
        db,
        owner: OWNER,
        scope: 'user',
        name: 'missing',
        path: 'SKILL.md',
      }),
    ).toBeNull()
  })
})
