import { mkdir, readdir, rm } from 'node:fs/promises'

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { FakeS3 } from '../../../testing/fake-s3'
import { conflictOf, otherRunPathsOf } from '../conflict-name'
import { folderRun, LIVE, type FolderRun } from './folder-rig'

let s3: FakeS3
let runs: FolderRun[]

const open = async (name: string): Promise<FolderRun> => {
  const run = await folderRun({ s3, name })
  runs.push(run)
  await run.pull()
  return run
}

const savedTexts = (): readonly (string | undefined)[] =>
  s3
    .keys(LIVE)
    .map((key) => s3.text(key))
    .sort()

beforeEach(() => {
  s3 = new FakeS3()
  runs = []
  s3.put({ key: `${LIVE}NOTES.md`, text: 'start' })
})

afterEach(async () => {
  await Promise.all(runs.map((run) => run.stop()))
  await s3.stop()
})

describe('two runs that change the same file', () => {
  it('keeps both versions when they save at the same time', async () => {
    const [left, right] = [await open('run-1'), await open('run-2')]
    await Promise.all([left.write('NOTES.md', 'left'), right.write('NOTES.md', 'right')])
    const answers = await Promise.all([left.flush(), right.flush()])

    expect(savedTexts()).toEqual(['left', 'right'])
    const conflicts = answers.flatMap((answer) => answer.conflicts)
    expect(conflicts).toHaveLength(1)
    expect(conflicts[0]?.path).toBe('NOTES.md')
    expect(conflicts[0]?.other).toMatch(/^NOTES\.other-run-[0-9a-f]{8}\.md$/)
  })

  it('keeps both versions when the second run only finds out at its next turn', async () => {
    const [left, right] = [await open('run-1'), await open('run-2')]
    await left.write('NOTES.md', 'left')
    await left.flush()
    await right.write('NOTES.md', 'right')
    const answer = await right.pull()
    expect(await right.read('NOTES.md')).toBe('right')
    expect(await right.read(answer.conflicts[0]?.other ?? 'none')).toBe('left')
    await right.flush()
    expect(savedTexts()).toEqual(['left', 'right'])
  })

  it('shows the open conflict to the next run, until an agent merges it', async () => {
    const [left, right] = [await open('run-1'), await open('run-2')]
    await left.write('NOTES.md', 'left')
    await left.flush()
    await right.write('NOTES.md', 'right')
    await right.flush()

    const next = await open('run-3')
    const other = (await next.pull()).conflicts[0]?.other ?? 'none'
    await next.write('NOTES.md', 'left and right')
    await rm(next.path(other))
    expect((await next.flush()).conflicts).toEqual([])
    expect(savedTexts()).toEqual(['left and right'])
  })

  it('saves the copy of the other version before it replaces that version', async () => {
    const [left, right] = [await open('run-1'), await open('run-2')]
    await left.write('NOTES.md', 'left')
    await left.flush()
    s3.calls.length = 0
    await right.write('NOTES.md', 'right')
    await right.flush()
    const saved = s3.calls
      .filter(
        ({ method, status, key }) => method === 'PUT' && status === 200 && key.startsWith(LIVE),
      )
      .map(({ key }) => key)
    expect(saved).toHaveLength(2)
    expect(saved[0]).toContain('.other-run-')
    expect(saved[1]).toBe(`${LIVE}NOTES.md`)
  })

  it('makes no conflict of two runs that wrote the same bytes', async () => {
    const [left, right] = [await open('run-1'), await open('run-2')]
    await Promise.all([left.write('NOTES.md', 'same'), right.write('NOTES.md', 'same')])
    await Promise.all([left.flush(), right.flush()])
    expect(savedTexts()).toEqual(['same'])
  })

  it('keeps an edit that another run deleted, and a version that this run deleted', async () => {
    const [left, right] = [await open('run-1'), await open('run-2')]
    await rm(left.path('NOTES.md'))
    await left.flush()
    await right.write('NOTES.md', 'edited')
    await right.pull()
    await right.flush()
    expect(s3.text(`${LIVE}NOTES.md`)).toBe('edited')

    await left.pull()
    await right.write('NOTES.md', 'edited again')
    await right.flush()
    await rm(left.path('NOTES.md'))
    await left.flush()
    expect(s3.text(`${LIVE}NOTES.md`)).toBe('edited again')
    await left.pull()
    expect(await left.read('NOTES.md')).toBe('edited again')
  })

  it('keeps an edit made while the newer version downloads', async () => {
    const run = await open('run-1')
    await run.flush()
    s3.put({ key: `${LIVE}NOTES.md`, text: 'newer' })
    s3.before = async ({ method, key }) => {
      if (method !== 'GET' || key !== `${LIVE}NOTES.md`) return
      s3.before = undefined
      await run.write('NOTES.md', 'typed just now')
    }
    const answer = await run.pull()
    expect(await run.read('NOTES.md')).toBe('typed just now')
    expect(await run.read(answer.conflicts[0]?.other ?? 'none')).toBe('newer')
  })
})

describe('a daemon that dies', () => {
  it('uploads a change that was still on its way out, one time', async () => {
    const run = await open('run-1')
    await run.flush()
    await run.stop()
    await run.write('NOTES.md', 'late')
    await run.restart()
    await run.pull()
    await run.flush()
    expect(s3.text(`${LIVE}NOTES.md`)).toBe('late')
    expect(s3.written(`${LIVE}NOTES.md`)).toBe(1)
  })

  it('sends nothing again when it died between the upload and its own record of it', async () => {
    const run = await open('run-1')
    await run.flush()
    await run.stop()
    await run.write('NOTES.md', 'saved')
    s3.put({ key: `${LIVE}NOTES.md`, text: 'saved' })
    await run.restart()
    expect((await run.pull()).conflicts).toEqual([])
    await run.flush()
    expect(s3.written(`${LIVE}NOTES.md`)).toBe(0)
  })

  it('treats a new directory as empty, not as a wish to delete everything', async () => {
    const run = await open('run-1')
    await run.flush()
    await run.stop()
    await rm(run.root, { recursive: true })
    await mkdir(run.root)
    await run.restart()
    await run.pull()
    await run.flush()
    expect(s3.text(`${LIVE}NOTES.md`)).toBe('start')
    expect(await readdir(run.root)).toEqual(['NOTES.md'])
  })
})

describe('conflict names', () => {
  it('reads back the path that a copy belongs to', () => {
    const tag = 'abcdef0123456789abcdef0123456789'
    for (const path of ['NOTES.md', 'bin/tool', '.env', 'a.b/c', 'x/archive.tar.gz']) {
      const others = otherRunPathsOf({ path, tag })
      expect(others.map(conflictOf)).toEqual(others.map((other) => ({ path, other })))
    }
    expect(conflictOf('NOTES.md')).toBeNull()
  })
})
