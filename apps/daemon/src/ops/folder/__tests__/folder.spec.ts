import { chmod, rm, stat, symlink } from 'node:fs/promises'

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { FakeS3 } from '../../../testing/fake-s3'
import { quiet, waitUntil } from '../../watch/__tests__/watch-rig'
import { folderRun, LIVE, PREFIX, type FolderRun } from './folder-rig'

const TOOL = "bin/hello tool's é+1 &<x>.sh"

let s3: FakeS3
let runs: FolderRun[]

const open = async (name: string): Promise<FolderRun> => {
  const run = await folderRun({ s3, name })
  runs.push(run)
  return run
}

beforeEach(() => {
  s3 = new FakeS3()
  runs = []
})

afterEach(async () => {
  await Promise.all(runs.map((run) => run.stop()))
  await s3.stop()
})

describe('a folder that outlives its run', () => {
  it('gives the next run the files, their names and the executable bit', async () => {
    const first = await open('run-1')
    await first.pull()
    await first.write(TOOL, '#!/bin/sh\necho hi\n')
    await chmod(first.path(TOOL), 0o755)
    await first.write('NOTES.md', 'remember this')
    expect(await first.flush()).toMatchObject({ failure: null, unsaved: [] })

    const second = await open('run-2')
    expect(await second.pull()).toMatchObject({ pulled: true, notes: 'remember this' })
    expect((await stat(second.path(TOOL))).mode & 0o777).toBe(0o755)
  })

  it('uploads a change by itself, without a call from the host', async () => {
    const run = await open('run-1')
    await run.pull()
    await run.flush()
    await quiet(700)
    await run.write('deep/down/log.txt', 'one')
    await waitUntil(() => s3.text(`${LIVE}deep/down/log.txt`) === 'one', 5_000)
  })

  it('deletes what the agent deleted, and brings a deletion to an idle run', async () => {
    s3.put({ key: `${LIVE}old.txt`, text: 'old' })
    const run = await open('run-1')
    const idle = await open('run-2')
    await run.pull()
    await idle.pull()
    await rm(run.path('old.txt'))
    await run.flush()
    expect(s3.keys(LIVE)).toEqual([])
    await idle.pull()
    expect(await Bun.file(idle.path('old.txt')).exists()).toBe(false)
  })

  it('reads a listing of several pages before it believes a file is gone', async () => {
    s3.pageSize = 2
    for (const name of ['a', 'b', 'c', 'd', 'e']) s3.put({ key: `${LIVE}${name}`, text: name })
    const run = await open('run-1')
    await run.pull()
    await run.pull()
    expect(await run.read('e')).toBe('e')
  })

  it('skips git data and packages, and reports a symbolic link', async () => {
    const run = await open('run-1')
    await run.pull()
    await run.write('.git/config', 'x')
    await run.write('tool/node_modules/a/index.js', 'x')
    await run.write('tool/index.js', 'x')
    await symlink('tool/index.js', run.path('link'))
    const answer = await run.flush()
    expect(s3.keys(LIVE)).toEqual([`${LIVE}tool/index.js`])
    expect(answer.unsaved).toEqual([{ path: 'link', reason: 'a symbolic link is not saved' }])
  })
})

describe('an old run that wakes up', () => {
  it('takes newer files and never writes its old copy over them', async () => {
    s3.put({ key: `${LIVE}NOTES.md`, text: 'v1' })
    const old = await open('run-1')
    await old.pull()
    const newer = await open('run-2')
    await newer.pull()
    await newer.write('NOTES.md', 'v2')
    await newer.flush()

    await old.write('other.txt', 'mine')
    await old.flush()
    expect(s3.text(`${LIVE}NOTES.md`)).toBe('v2')
    expect(await old.pull()).toMatchObject({ notes: 'v2', conflicts: [] })
    expect(await old.read('NOTES.md')).toBe('v2')
  })

  it('does not give the agent its own notes back', async () => {
    const run = await open('run-1')
    await run.pull()
    await run.write('NOTES.md', 'mine')
    await run.flush()
    expect((await run.pull()).notes).toBeNull()
  })
})

describe('snapshots', () => {
  it('lets a pull pass while the copies still run', async () => {
    s3.put({ key: `${LIVE}NOTES.md`, text: 'before' })
    let release: () => void = () => undefined
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    s3.before = async ({ method, key }) => {
      if (method === 'PUT' && key.includes('/snapshots/')) await held
    }
    const run = await open('run-1')
    await run.pull()
    await quiet(50)
    await run.write('NOTES.md', 'after')
    expect(await run.pull()).toMatchObject({ pulled: true })
    await quiet(700)
    expect(s3.text(`${LIVE}NOTES.md`)).toBe('before')
    release()
    await run.flush()
    expect(s3.text(`${LIVE}NOTES.md`)).toBe('after')
    expect(s3.text(`${PREFIX}snapshots/run-1/NOTES.md`)).toBe('before')
  })

  it('copies the folder before the first upload of a run, once, and keeps 30', async () => {
    s3.put({ key: `${LIVE}NOTES.md`, text: 'before' })
    for (let run = 10; run < 41; run += 1) {
      s3.put({ key: `${PREFIX}snapshots/2026-${run}/NOTES.md`, text: 'old' })
    }
    const run = await open('2027-01')
    await run.pull()
    await run.write('NOTES.md', 'after')
    await run.flush()
    await run.restart()
    await run.pull()
    await run.flush()
    expect(s3.text(`${PREFIX}snapshots/2027-01/NOTES.md`)).toBe('before')
    expect(s3.keys(`${PREFIX}snapshots/`)).toHaveLength(30)
    expect(s3.keys(`${PREFIX}snapshots/2026-11/`)).toEqual([])
  })
})

describe('a store that does not answer', () => {
  it('names the unsaved file, keeps trying and saves it later', async () => {
    const run = await open('run-1')
    await run.pull()
    await run.flush()
    s3.down = true
    await run.write('NOTES.md', 'kept')
    const answer = await run.flush(2_000)
    expect(answer.failure).not.toBeNull()
    expect(answer.unsaved.map(({ path }) => path)).toEqual(['NOTES.md'])
    s3.down = false
    await waitUntil(() => s3.text(`${LIVE}NOTES.md`) === 'kept', 10_000)
  })

  it('reports a failed first pull and deletes nothing', async () => {
    s3.put({ key: `${LIVE}NOTES.md`, text: 'there' })
    s3.down = true
    const run = await open('run-1')
    expect(await run.pull()).toMatchObject({ pulled: false })
    s3.down = false
    await waitUntil(() => Bun.file(run.path('NOTES.md')).size > 0, 10_000)
    await quiet(700)
    expect(s3.text(`${LIVE}NOTES.md`)).toBe('there')
  })
})
