import { describe, expect, it } from 'bun:test'

import { toThreadId, type RecordEvent } from '@dltech/atlas-core'
import { useTestDatabase } from '@dltech/atlas-db/testing'
import type { Db } from '@dltech/atlas-db'
import { SKILL_LISTING_HEADING, skillsPodOf } from '@dltech/atlas-plugin-skills/pod'
import { podLogOf } from '@dltech/atlas-plugin-sdk/testing'
import { seedOwner, seedSetting, seedSkill } from './config-reader.fixture'
import { registeredHostViews } from '../../registered-plugins'
import { podContextOf } from '../../testing/pod-context'
import { skillCloudPort } from '../skills'

const testDb = useTestDatabase()

const SESSION = 's-1'

const ENTRY = '---\nname: gamma\ndescription: does gamma\n---\n\ngamma body'

const readAs = async (args: {
  db: Db
}): Promise<{ listing: string; load: (name: string) => Promise<string> }> => {
  const port = skillCloudPort({ db: args.db })
  const pod = skillsPodOf({
    cloud: () => port.source(SESSION),
    writes: () => port.writer(SESSION),
  })
  const events: RecordEvent[] = []
  const ctx = {
    ...podContextOf(SESSION),
    append: async (drafts: readonly unknown[]) => {
      for (const draft of drafts) events.push(draft as RecordEvent)
    },
    ...podLogOf({ views: registeredHostViews, events: () => events }),
  }
  for (const resource of pod.resources ?? []) {
    const value = await resource.load({ ctx, directory: '/repo' })
    await ctx.append([
      { type: 'resource-loaded', resource: resource.name, fingerprint: 'rig', value },
    ])
  }
  const hooks = pod.hooks?.(ctx)
  const listed: string[] = []
  for (const hook of hooks?.beforeTurn ?? []) {
    const outcome = await hook.run({ threadId: toThreadId('t-1'), projectDirectory: '/repo' })
    for (const draft of outcome.drafts ?? []) {
      if (draft.type === 'context-loaded') listed.push(draft.content)
    }
  }
  const tool = pod.tools?.(ctx).find((candidate) => candidate.name === 'skill')
  if (tool === undefined) throw new Error('the pod offers no skill tool')
  return {
    listing: listed.join('\n'),
    load: async (name) => {
      const outcome = await tool.invoke({
        input: { name },
        signal: new AbortController().signal,
        idempotencyKey: 'k',
        projectDirectory: '/repo',
        threadId: toThreadId('t-1'),
      })
      return outcome.ok ? outcome.modelText : outcome.reason
    },
  }
}

describe('the cloud skill port', () => {
  it('lists the user and project rows and loads each SKILL.md', async () => {
    const { db } = testDb()
    await seedOwner(db)
    await seedSkill({ db, name: 'alpha', scope: 'user' })
    await seedSkill({ db, name: 'beta', scope: 'project' })
    const source = skillCloudPort({ db }).source(SESSION)

    const texts = await source.frontmatter()
    expect(texts.map((one) => `${one.scope}:${one.name}`).sort()).toEqual([
      'project:beta',
      'user:alpha',
    ])
    expect(
      source
        .entries()
        .map((one) => `${one.scope}:${one.name}`)
        .sort(),
    ).toEqual(['project:beta', 'user:alpha'])
    expect(await source.body({ name: 'alpha', description: 'a', scope: 'user' })).toMatchObject({
      text: 'body',
      revision: 1,
    })
    expect(
      await source.file({ name: 'alpha', description: 'a', scope: 'user' }, 'nope.md'),
    ).toBeNull()
  })

  it('lists the files of a cloud skill and returns a binary row as bytes', async () => {
    const { db } = testDb()
    await seedOwner(db)
    await seedSkill({ db, name: 'alpha', scope: 'user' })
    const skill = await db.orm.public.Skill.first({ userId: 'user-1', name: 'alpha' })
    if (skill === null || skill === undefined) throw new Error('the fixture seeded no skill')
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    )
    await db.orm.public.SkillFile.create({
      skillId: skill.id,
      path: 'assets/logo.png',
      revision: 1,
      contentHash: 'h-logo',
      content: png,
      isText: false,
      size: png.byteLength,
    })
    const source = skillCloudPort({ db }).source(SESSION)

    expect(await source.files({ name: 'alpha', description: 'a', scope: 'user' })).toEqual([
      { path: 'SKILL.md', isText: true, sizeBytes: 4 },
      { path: 'assets/logo.png', isText: false, sizeBytes: png.byteLength },
    ])
    const found = await source.file(
      { name: 'alpha', description: 'a', scope: 'user' },
      'assets/logo.png',
    )
    expect(found?.isText).toBe(false)
    expect(Array.from(found?.bytes ?? [])).toEqual(Array.from(png))
  })

  it('writes a skill the source sees on its next read, refuses a stale edit, and removes it', async () => {
    const { db } = testDb()
    await seedOwner(db)
    const port = skillCloudPort({ db })
    const source = port.source(SESSION)
    const writer = port.writer(SESSION)

    expect(
      await writer.write({
        scope: 'user',
        name: 'gamma',
        path: 'SKILL.md',
        body: ENTRY,
        description: 'does gamma',
        baseRevision: 0,
      }),
    ).toEqual({ ok: true, revision: 1 })

    await source.frontmatter()
    expect(source.entries().map((one) => one.name)).toContain('gamma')

    expect(
      await writer.write({
        scope: 'user',
        name: 'gamma',
        path: 'SKILL.md',
        body: `${ENTRY}\nmore`,
        description: 'does gamma',
        baseRevision: 0,
      }),
    ).toMatchObject({ ok: false, current: { revision: 1 } })

    expect(await writer.remove({ scope: 'user', name: 'gamma' })).toEqual({
      ok: true,
      revision: 0,
    })
    await source.frontmatter()
    expect(source.entries().map((one) => one.name)).not.toContain('gamma')
  })

  it('keeps a built-in out of reach of the writer', async () => {
    const { db } = testDb()
    await seedOwner(db)

    expect(
      await skillCloudPort({ db }).writer(SESSION).write({
        scope: 'user',
        name: 'commit',
        path: 'SKILL.md',
        body: ENTRY,
        description: null,
        baseRevision: 0,
      }),
    ).toMatchObject({ ok: false })
  })

  it('answers empty and refuses to write for a session that does not exist', async () => {
    const { db } = testDb()
    await seedOwner(db)
    const port = skillCloudPort({ db })
    const source = port.source('s-missing')

    expect(await source.frontmatter()).toEqual([])
    expect(source.entries()).toEqual([])
    expect(await source.body({ name: 'alpha', description: 'a', scope: 'user' })).toBeNull()
    expect(await port.writer('s-missing').remove({ scope: 'user', name: 'alpha' })).toMatchObject({
      ok: false,
    })
  })

  it('reads the per-turn suggestion setting, on by default, with the project over the user', async () => {
    const { db } = testDb()
    await seedOwner(db)
    const port = skillCloudPort({ db })
    expect(await port.suggests('s-1')).toBe(true)
    expect(await port.suggests('s-missing')).toBe(false)

    await seedSetting({ db, scope: 'user', key: 'skills.suggest', value: false })
    expect(await skillCloudPort({ db }).suggests('s-1')).toBe(false)

    await seedSetting({ db, scope: 'project', key: 'skills.suggest', value: true })
    expect(await skillCloudPort({ db }).suggests('s-1')).toBe(true)
  })
})

describe('the skills pod over the cloud port', () => {
  it('renders the cloud skills and the built-ins in the listing and loads a cloud skill', async () => {
    const { db } = testDb()
    await seedOwner(db)
    await seedSkill({ db, name: 'alpha', scope: 'user' })
    const session = await readAs({ db })

    expect(session.listing).toContain(SKILL_LISTING_HEADING)
    expect(session.listing).toContain('- alpha: alpha description')
    expect(session.listing).toContain('- commit:')
    expect(await session.load('alpha')).toContain('body')
  })
})
