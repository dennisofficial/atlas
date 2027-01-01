import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { FOLDER_NOTES_MAX_BYTES, type FolderCopyResult } from '@dltech/atlas-protocol'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { FakeS3 } from '../../../testing/fake-s3'
import { FolderCopies } from '../copy'
import { accessOf, LIVE } from './folder-rig'

let s3: FakeS3
let disk: string
let root: string
let copies: FolderCopies

const copy = (signal: AbortSignal = new AbortController().signal): Promise<FolderCopyResult> =>
  copies.copy({ op: { op: 'folder.copy', root, access: accessOf(s3) }, signal })

const read = (path: string): Promise<string> => readFile(join(root, path), 'utf8')

const downloads = (): readonly string[] =>
  s3.calls.filter((call) => call.method === 'GET' && call.key !== '').map((call) => call.key)

beforeEach(async () => {
  s3 = new FakeS3()
  disk = await mkdtemp(join(tmpdir(), 'atlas-folder-copy-'))
  root = join(disk, 'routine-copies', 'r1')
  copies = new FolderCopies()
})

afterEach(async () => {
  await s3.stop()
  await rm(disk, { recursive: true, force: true })
})

describe('FolderCopies', () => {
  it('brings the live folder down with sizes, modes and the notes, and writes nothing', async () => {
    s3.put({ key: `${LIVE}NOTES.md`, text: 'the notebook' })
    s3.put({ key: `${LIVE}bin/run`, text: '#!/bin/sh\n', mode: '755' })
    s3.put({ key: 'routine-folders/r1/snapshots/run-1/old.md', text: 'not live' })

    const answer = await copy()

    expect(answer).toEqual({
      files: [
        { path: 'NOTES.md', size: 12 },
        { path: 'bin/run', size: 10 },
      ],
      problems: [],
      notes: 'the notebook',
    })
    expect(await read('NOTES.md')).toBe('the notebook')
    expect((await stat(join(root, 'bin/run'))).mode & 0o777).toBe(0o755)
    expect(s3.calls.filter((call) => call.method !== 'GET')).toEqual([])
  })

  it('answers an empty folder with an empty directory', async () => {
    expect(await copy()).toEqual({ files: [], problems: [], notes: null })
    expect(await readdir(root)).toEqual([])
  })

  it('mirrors the folder again and downloads only what differs', async () => {
    s3.put({ key: `${LIVE}same.md`, text: 'same' })
    s3.put({ key: `${LIVE}changed.md`, text: 'before' })
    s3.put({ key: `${LIVE}edited.md`, text: 'theirs' })
    s3.put({ key: `${LIVE}gone/deep.md`, text: 'gone soon' })
    await copy()
    s3.put({ key: `${LIVE}changed.md`, text: 'after' })
    s3.objects.delete(`${LIVE}gone/deep.md`)
    await writeFile(join(root, 'edited.md'), 'mine')
    await writeFile(join(root, 'extra.md'), 'made here')
    s3.calls.length = 0

    const answer = await copy()

    expect(answer.files.map((file) => file.path)).toEqual(['changed.md', 'edited.md', 'same.md'])
    expect((await readdir(root)).sort()).toEqual(['changed.md', 'edited.md', 'same.md'])
    expect(await read('changed.md')).toBe('after')
    expect(await read('edited.md')).toBe('theirs')
    expect([...downloads()].sort()).toEqual([`${LIVE}changed.md`, `${LIVE}edited.md`])
    expect(await readdir(join(disk, 'routine-copies'))).toEqual(['r1'])
  })

  it('lists more files than one page of the listing holds', async () => {
    s3.pageSize = 2
    for (const name of ['a', 'b', 'c', 'd', 'e']) s3.put({ key: `${LIVE}${name}`, text: name })

    expect((await copy()).files).toHaveLength(5)
  })

  it('keeps the copy it has when the listing fails', async () => {
    s3.put({ key: `${LIVE}NOTES.md`, text: 'kept' })
    await copy()
    s3.cutListing = true

    await expect(copy()).rejects.toThrow('cut short')
    expect(await read('NOTES.md')).toBe('kept')
  })

  it('names a file it could not bring and brings the others', async () => {
    s3.put({ key: `${LIVE}good.md`, text: 'good' })
    s3.put({ key: `${LIVE}refused.md`, text: 'refused' })
    const bytes = new TextEncoder().encode('damaged on the way')
    s3.objects.set(`${LIVE}damaged.md`, { bytes, etag: 'not-its-md5', mode: '644' })
    s3.refuse = (call) => call.method === 'GET' && call.key === `${LIVE}refused.md`

    const answer = await copy()

    expect(answer.files.map((file) => file.path)).toEqual(['good.md'])
    expect(answer.problems.map((problem) => problem.path).sort()).toEqual([
      'damaged.md',
      'refused.md',
    ])
    expect(await readdir(root)).toEqual(['good.md'])
  })

  it('never writes a key outside the copy', async () => {
    s3.put({ key: `${LIVE}../escape.md`, text: 'outside' })

    const answer = await copy()

    expect(answer.problems.map((problem) => problem.path)).toEqual(['../escape.md'])
    expect(await readdir(join(disk, 'routine-copies'))).toEqual(['r1'])
  })

  it('does not take a file from behind a link that was put into the copy', async () => {
    s3.put({ key: `${LIVE}sub/same.md`, text: 'same' })
    await copy()
    const outside = join(disk, 'outside')
    await mkdir(outside)
    await writeFile(join(outside, 'same.md'), 'same')
    await rm(join(root, 'sub'), { recursive: true })
    await symlink(outside, join(root, 'sub'))

    await copy()

    expect(await readFile(join(outside, 'same.md'), 'utf8')).toBe('same')
    expect(await read('sub/same.md')).toBe('same')
  })

  it('cuts the notes and keeps the file whole', async () => {
    const long = 'n'.repeat(FOLDER_NOTES_MAX_BYTES + 10)
    s3.put({ key: `${LIVE}NOTES.md`, text: long })

    const answer = await copy()

    expect(answer.notes).toHaveLength(FOLDER_NOTES_MAX_BYTES)
    expect(await read('NOTES.md')).toHaveLength(long.length)
  })

  it('streams a file of several megabytes to disk', async () => {
    const text = 'x'.repeat(8 * 1024 * 1024)
    s3.put({ key: `${LIVE}clip.mp4`, text })

    const answer = await copy()

    expect(answer.files).toEqual([{ path: 'clip.mp4', size: text.length }])
    const md5 = createHash('md5')
      .update(await readFile(join(root, 'clip.mp4')))
      .digest('hex')
    expect(md5).toBe(createHash('md5').update(text).digest('hex'))
  })

  it('stops when the call is cancelled and keeps the copy it has', async () => {
    s3.put({ key: `${LIVE}NOTES.md`, text: 'first' })
    await copy()
    s3.put({ key: `${LIVE}NOTES.md`, text: 'second' })
    const cancelled = new AbortController()
    s3.before = async (call) => {
      if (call.key !== `${LIVE}NOTES.md`) return
      cancelled.abort()
      await new Promise<never>(() => {})
    }

    await expect(copy(cancelled.signal)).rejects.toThrow()
    expect(await read('NOTES.md')).toBe('first')
  })

  it('runs two copies of one directory one after the other', async () => {
    s3.put({ key: `${LIVE}a.md`, text: 'a' })
    s3.put({ key: `${LIVE}b.md`, text: 'b' })

    const [first, second] = await Promise.all([copy(), copy()])

    expect(first.problems).toEqual([])
    expect(second.problems).toEqual([])
    expect((await readdir(root)).sort()).toEqual(['a.md', 'b.md'])
    expect(downloads()).toHaveLength(2)
  })
})
