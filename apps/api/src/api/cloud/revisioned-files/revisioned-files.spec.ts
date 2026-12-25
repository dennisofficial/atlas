import { createHash } from 'node:crypto'
import type { INestApplication } from '@nestjs/common'
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common'
import { db, violatedConstraint } from '@dltech/atlas-db'
import { seedUser, useTestDatabase } from '@dltech/atlas-db/testing'
import { GithubService } from '@dltech/atlas-github'
import { ESkillScope } from '@dltech/atlas-wire'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, spyOn } from 'bun:test'
import { GroupsService } from '../project-groups/project-groups.service'
import { projectPhotosProvider } from '../projects/project-photos.fixture'
import { ProjectsService } from '../projects/projects.service'
import { buildSessionTrpcApp } from '../session-trpc-test-app'
import { SkillUsageService } from '../skills/skill-usage.service'
import { SkillsService } from '../skills/skills.service'
import { UserFilesService } from '../user-files/user-files.service'
import { createFirstRevision } from './revisioned-file'

const USER = 'file-writer'
const PATH = 'references/notes.md'

type FileWrite = { path: string; content: string; contentHash: string; baseRevision: number }
type StoredFile = { revision: number; contentHash: string }

type Resource = {
  put: (write: FileWrite) => Promise<{ revision: number }>
  remove: (target: { path: string; baseRevision: number }) => Promise<unknown>
  stored: () => Promise<StoredFile | null>
  afterNextLookup: (interleaved: () => Promise<unknown>) => { mockRestore: () => void }
}

const hashOf = (text: string) => createHash('sha256').update(text).digest('hex')

const writeOf = (args: { text: string; baseRevision: number; path?: string }): FileWrite => ({
  path: args.path ?? PATH,
  content: Buffer.from(args.text).toString('base64'),
  contentHash: hashOf(args.text),
  baseRevision: args.baseRevision,
})

const failureOf = (attempt: Promise<unknown>): Promise<unknown> =>
  attempt.then(
    () => undefined,
    (error: unknown) => error,
  )

const conflictBodyOf = async (attempt: Promise<unknown>): Promise<unknown> => {
  const failure = await failureOf(attempt)
  expect(failure).toBeInstanceOf(ConflictException)
  return failure instanceof ConflictException ? failure.getResponse() : undefined
}

const badRequestOf = async (attempt: Promise<unknown>): Promise<string | undefined> => {
  const failure = await failureOf(attempt)
  expect(failure).toBeInstanceOf(BadRequestException)
  return failure instanceof BadRequestException ? failure.message : undefined
}

const conflictWith = (current: StoredFile) => ({
  statusCode: 409,
  message: 'the file changed since baseRevision',
  currentRevision: current.revision,
  contentHash: current.contentHash,
})

const userFiles = (): Resource => {
  const service = new UserFilesService()
  const target = { userId: USER, tree: 'instructions' }
  const lookup = db.orm.public.UserFile.first.bind(db.orm.public.UserFile)
  return {
    put: (write) => service.put({ ...target, ...write }),
    remove: (file) => service.remove({ ...target, ...file }),
    stored: () => db.orm.public.UserFile.first({ ...target, path: PATH }),
    afterNextLookup: (interleaved) =>
      spyOn(db.orm.public.UserFile, 'first')
        .mockImplementation(lookup)
        .mockImplementationOnce(async () => {
          const seen = await lookup({ ...target, path: PATH })
          await interleaved()
          return seen
        }),
  }
}

const skillFiles = (service: SkillsService): Resource => {
  const target = { userId: USER, scope: ESkillScope.Personal, skill: 'review' }
  const lookup = db.orm.public.SkillFile.first.bind(db.orm.public.SkillFile)
  return {
    put: (write) => service.put({ ...target, ...write }),
    remove: (file) => service.remove({ ...target, ...file }),
    stored: () => lookup({ path: PATH }),
    afterNextLookup: (interleaved) =>
      spyOn(db.orm.public.SkillFile, 'first')
        .mockImplementation(lookup)
        .mockImplementationOnce(async () => {
          const seen = await lookup({ path: PATH })
          await interleaved()
          return seen
        }),
  }
}

describe('revisioned files', () => {
  useTestDatabase()
  let app: INestApplication

  beforeAll(async () => {
    app = await buildSessionTrpcApp({
      providers: [
        SkillsService,
        SkillUsageService,
        ProjectsService,
        projectPhotosProvider(),
        GroupsService,
        { provide: GithubService, useValue: { findToken: async () => undefined } },
      ],
    })
  })
  afterAll(() => app.close())
  beforeEach(async () => {
    await seedUser({ db, id: USER })
    await db.orm.public.Skill.create({ userId: USER, name: 'review' })
  })

  describe.each([
    { resource: 'user files', open: userFiles },
    { resource: 'skill files', open: () => skillFiles(app.get(SkillsService)) },
  ])('$resource', ({ open }) => {
    let files: Resource
    let lookupSpy: { mockRestore: () => void } | undefined

    beforeEach(() => {
      files = open()
    })
    afterEach(() => {
      lookupSpy?.mockRestore()
      lookupSpy = undefined
    })

    it('counts revisions up from 1', async () => {
      expect(await files.put(writeOf({ text: 'one', baseRevision: 0 }))).toEqual({ revision: 1 })
      expect(await files.put(writeOf({ text: 'two', baseRevision: 1 }))).toEqual({ revision: 2 })

      expect(await files.stored()).toMatchObject({ revision: 2, contentHash: hashOf('two') })
    })

    it('accepts an upper-case hash and stores it in lower case', async () => {
      const write = writeOf({ text: 'one', baseRevision: 0 })

      await files.put({ ...write, contentHash: write.contentHash.toUpperCase() })

      expect((await files.stored())?.contentHash).toBe(hashOf('one'))
    })

    it.each([
      ['empty', '', 'a path must be a non-empty string of at most 500 characters'],
      ['too long', 'a'.repeat(501), 'a path must be a non-empty string of at most 500 characters'],
      ['absolute', '/etc/passwd', 'a path must be relative'],
      ['backslash', 'a\\b', 'a path must not contain backslashes or NUL'],
      ['NUL', 'a\0b', 'a path must not contain backslashes or NUL'],
      ['traversal', 'a/../b', 'a path must not contain empty, `.` or `..` segments'],
      ['dot segment', './b', 'a path must not contain empty, `.` or `..` segments'],
      ['empty segment', 'a//b', 'a path must not contain empty, `.` or `..` segments'],
      ['padded segment', 'a/ b', 'a path segment must not have surrounding whitespace'],
    ])('refuses a %s path on put and remove', async (_label, path, reason) => {
      expect(await badRequestOf(files.put(writeOf({ text: 'x', baseRevision: 0, path })))).toBe(
        reason,
      )
      expect(await badRequestOf(files.remove({ path, baseRevision: 1 }))).toBe(reason)
    })

    it('accepts a path of exactly 500 characters', async () => {
      expect(
        await files.put(writeOf({ text: 'x', baseRevision: 0, path: 'a'.repeat(500) })),
      ).toEqual({ revision: 1 })
    })

    it('refuses content that is not base64 or does not match its hash', async () => {
      const write = writeOf({ text: 'one', baseRevision: 0 })

      expect(await badRequestOf(files.put({ ...write, content: '***' }))).toBe(
        'content must be base64',
      )
      expect(await badRequestOf(files.put({ ...write, contentHash: hashOf('other') }))).toBe(
        'contentHash does not match the content',
      )
      expect(await files.stored()).toBeNull()
    })

    it('refuses to create over a revision the file never had', async () => {
      expect(await conflictBodyOf(files.put(writeOf({ text: 'one', baseRevision: 3 })))).toEqual(
        conflictWith({ revision: 0, contentHash: '' }),
      )
      expect(await files.stored()).toBeNull()
    })

    it('refuses a stale put and a stale remove with the current revision', async () => {
      await files.put(writeOf({ text: 'one', baseRevision: 0 }))
      await files.put(writeOf({ text: 'two', baseRevision: 1 }))
      const current = { revision: 2, contentHash: hashOf('two') }

      expect(await conflictBodyOf(files.put(writeOf({ text: 'late', baseRevision: 1 })))).toEqual(
        conflictWith(current),
      )
      expect(await conflictBodyOf(files.remove({ path: PATH, baseRevision: 1 }))).toEqual(
        conflictWith(current),
      )
      expect(await files.stored()).toMatchObject(current)
    })

    it('answers not found when it removes a file that never existed', async () => {
      expect(await failureOf(files.remove({ path: PATH, baseRevision: 1 }))).toBeInstanceOf(
        NotFoundException,
      )
    })

    it('answers the winner when a create loses the insert race', async () => {
      lookupSpy = files.afterNextLookup(() =>
        files.put(writeOf({ text: 'winner', baseRevision: 0 })),
      )

      expect(await conflictBodyOf(files.put(writeOf({ text: 'loser', baseRevision: 0 })))).toEqual(
        conflictWith({ revision: 1, contentHash: hashOf('winner') }),
      )
      expect(await files.stored()).toMatchObject({ revision: 1, contentHash: hashOf('winner') })
    })

    it.each([
      ['put', () => files.put(writeOf({ text: 'loser', baseRevision: 1 }))],
      ['remove', () => files.remove({ path: PATH, baseRevision: 1 })],
    ])('answers the winner when a %s loses the update race', async (_label, lose) => {
      await files.put(writeOf({ text: 'one', baseRevision: 0 }))
      lookupSpy = files.afterNextLookup(() =>
        files.put(writeOf({ text: 'winner', baseRevision: 1 })),
      )

      expect(await conflictBodyOf(lose())).toEqual(
        conflictWith({ revision: 2, contentHash: hashOf('winner') }),
      )
      expect(await files.stored()).toMatchObject({ revision: 2, contentHash: hashOf('winner') })
    })
  })

  it('answers revision 0 when the skill file is gone before the losing put reads it again', async () => {
    const files = skillFiles(app.get(SkillsService))
    await files.put(writeOf({ text: 'one', baseRevision: 0 }))
    const lookupSpy = files.afterNextLookup(() => files.remove({ path: PATH, baseRevision: 1 }))

    const body = await conflictBodyOf(files.put(writeOf({ text: 'loser', baseRevision: 1 })))
    lookupSpy.mockRestore()

    expect(body).toEqual(conflictWith({ revision: 0, contentHash: '' }))
  })

  it('passes on a create failure that is not a lost race', async () => {
    await db.orm.public.User.where({ id: USER }).delete()

    const failure = await failureOf(userFiles().put(writeOf({ text: 'one', baseRevision: 0 })))

    expect(failure).toBeInstanceOf(Error)
    expect(failure).not.toBeInstanceOf(ConflictException)
  })

  it('passes on a unique violation of another key', async () => {
    const failure = await failureOf(
      createFirstRevision({
        baseRevision: 0,
        keyConstraint: 'SkillFile_skillId_path_key',
        create: () => db.orm.public.Skill.create({ userId: USER, name: 'review' }),
        readCurrent: async () => null,
      }),
    )

    expect(violatedConstraint(failure)).toBe('Skill_userId_name_key')
  })
})
