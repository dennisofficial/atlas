import { beforeEach, describe, expect, test } from 'bun:test'
import { mkdir, mkdtemp, readFile, realpath, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { descentDirectoriesOf, nestedDirectoriesOf, touchedPathsOf } from '../instructions/files'
import { PathOutsideRootError } from '../prebuilt/paths'
import { AgentFileSystemAdapter } from '../sandbox/ports/agent-files'
import { LocalFileSystemPort } from '../sandbox/ports/local-files'
import { skillRootsOf } from '../skills/discovery'
import { callSkill, skillText, workspace, writeSkill } from './skills-fixtures'

describe('LocalFileSystemPort confinement', () => {
  let root: string
  let sibling: string
  let grants: string
  let grantsSibling: string
  let files: LocalFileSystemPort

  beforeEach(async () => {
    const parent = await realpath(await mkdtemp(join(tmpdir(), 'atlas-confinement-')))
    root = join(parent, 'work')
    sibling = join(parent, 'work-other')
    grants = join(parent, 'grants')
    grantsSibling = join(parent, 'grants-other')
    for (const directory of [root, sibling, grants, grantsSibling]) {
      await mkdir(directory)
      await writeFile(join(directory, 'file.txt'), directory)
    }
    files = new LocalFileSystemPort({ root, readRoots: [grants] })
  })

  const refused = async (operation: Promise<unknown>): Promise<void> => {
    await expect(operation).rejects.toBeInstanceOf(PathOutsideRootError)
  }

  test('reads the root itself, a read root itself and their files', async () => {
    expect((await files.stat({ path: root })).isDirectory()).toBe(true)
    expect((await files.stat({ path: grants })).isDirectory()).toBe(true)
    expect(await files.readFile({ path: join(root, 'file.txt') })).toBe(root)
    expect(await files.readFile({ path: join(grants, 'file.txt') })).toBe(grants)
  })

  test('refuses to read a sibling whose name starts with the root name', async () => {
    await refused(files.readFile({ path: join(sibling, 'file.txt') }))
    await refused(files.readFile({ path: join(grantsSibling, 'file.txt') }))
  })

  test('refuses to read through a symlink into such a sibling', async () => {
    await symlink(sibling, join(root, 'link'))
    await symlink(grantsSibling, join(grants, 'link'))

    await refused(files.readFile({ path: join(root, 'link/file.txt') }))
    await refused(files.readFile({ path: join(grants, 'link/file.txt') }))
  })

  test('checks a missing path against its nearest existing directory', async () => {
    await symlink(sibling, join(root, 'link'))

    await refused(files.stat({ path: join(root, 'link/a/b.txt') }))
    await expect(files.stat({ path: join(root, 'a/b.txt') })).rejects.toMatchObject({
      code: 'ENOENT',
    })
  })

  test('writes the root itself and a new nested path', async () => {
    await files.mkdir({ path: root })
    await files.mkdir({ path: join(root, 'a/b') })
    await files.writeFile({ path: join(root, 'a/b/new.txt'), content: 'new' })

    expect(await readFile(join(root, 'a/b/new.txt'), 'utf8')).toBe('new')
  })

  test('refuses to write a sibling, directly or through a symlink', async () => {
    await symlink(sibling, join(root, 'link'))
    await symlink(join(sibling, 'file.txt'), join(root, 'file-link.txt'))

    await refused(files.writeFile({ path: join(sibling, 'file.txt'), content: 'escaped' }))
    await refused(files.writeFile({ path: join(root, 'link/file.txt'), content: 'escaped' }))
    await refused(files.writeFile({ path: join(root, 'file-link.txt'), content: 'escaped' }))

    expect(await readFile(join(sibling, 'file.txt'), 'utf8')).toBe(sibling)
  })

  test('refuses to write through a link outside the root that points back into it', async () => {
    await symlink(root, join(sibling, 'back'))

    await refused(files.writeFile({ path: join(sibling, 'back/file.txt'), content: 'escaped' }))

    expect(await readFile(join(root, 'file.txt'), 'utf8')).toBe(root)
  })

  test('refuses to replace a link that sits in a sibling but points into the root', async () => {
    await symlink(sibling, join(root, 'link'))
    await symlink(join(root, 'file.txt'), join(sibling, 'inward.txt'))

    await refused(files.removeFile({ path: join(root, 'link/inward.txt') }))
  })
})

describe('AgentFileSystemAdapter confinement', () => {
  const adapter = new AgentFileSystemAdapter(new LocalFileSystemPort(), '/work', ['/grants'])

  test('accepts the root, a child and a relative path', () => {
    expect(adapter.assertInside('/work', 'write')).toBe('/work')
    expect(adapter.assertInside('/work/a/../b.ts', 'write')).toBe('/work/b.ts')
    expect(adapter.assertInside('b.ts', 'write')).toBe('/work/b.ts')
  })

  test('accepts a read root for reads and never for writes', () => {
    expect(adapter.assertInside('/grants', 'read')).toBe('/grants')
    expect(adapter.assertInside('/grants/a.txt', 'read')).toBe('/grants/a.txt')
    expect(() => adapter.assertInside('/grants/a.txt', 'write')).toThrow(PathOutsideRootError)
  })

  test('refuses a sibling whose name starts with the root name', () => {
    expect(() => adapter.assertInside('/work-other/a.ts', 'read')).toThrow(PathOutsideRootError)
    expect(() => adapter.assertInside('/work-other/a.ts', 'write')).toThrow(PathOutsideRootError)
    expect(() => adapter.assertInside('/grants-other/a.ts', 'read')).toThrow(PathOutsideRootError)
  })
})

describe('skills confinement', () => {
  test('bounds a directory by the project only when it sits inside it', () => {
    expect(
      skillRootsOf({ directories: ['.', 'skills', '../work-other'], projectDirectory: '/work' }),
    ).toEqual([
      { path: '/work', boundary: '/work' },
      { path: '/work/skills', boundary: '/work' },
      { path: '/work-other', boundary: '/work-other' },
    ])
  })

  test('refuses a sibling skill whose name starts with the skill name', async () => {
    const cwd = await workspace()
    const skills = join(cwd, '.agents/skills')
    await writeSkill({
      root: skills,
      directory: 'demo',
      text: skillText({ name: 'demo', description: 'Demo', body: 'body' }),
    })
    await mkdir(join(skills, 'demo-other'))
    await writeFile(join(skills, 'demo-other/notes.md'), 'other notes')

    const { result } = await callSkill({
      cwd,
      input: { name: 'demo', path: '../demo-other/notes.md' },
    })

    expect(result?.error?.message).toContain('is not a path inside the demo skill')
  })

  test('treats the skill directory itself as inside but not a file', async () => {
    const cwd = await workspace()
    await writeSkill({
      root: join(cwd, '.agents/skills'),
      directory: 'demo',
      text: skillText({ name: 'demo', description: 'Demo', body: 'body' }),
    })

    const { result } = await callSkill({ cwd, input: { name: 'demo', path: '.' } })

    expect(result?.error?.message).toContain('bundles no readable file at "."')
  })
})

describe('instructions confinement', () => {
  const touched = (path: string): readonly string[] =>
    touchedPathsOf({ input: { path }, projectDirectory: '/work', root: '/work' })

  test('collects a touched path and its parent up to the root', () => {
    expect(touched('src/a.ts')).toEqual(['/work/src/a.ts', '/work/src'])
    expect(touched('a.ts')).toEqual(['/work/a.ts', '/work'])
    expect(touched('.')).toEqual(['/work'])
  })

  test('ignores a sibling whose name starts with the root name', () => {
    expect(touched('/work-other/a.ts')).toEqual([])
    expect(descentDirectoriesOf({ root: '/work', directory: '/work-other/a' })).toEqual(['/work'])
    expect(
      nestedDirectoriesOf({ root: '/work', covered: [], touched: ['/work-other/a', '/work/a/b'] }),
    ).toEqual(['/work/a', '/work/a/b'])
  })
})
