import { openSync, closeSync, writeFileSync, writeSync } from 'node:fs'
import { appendFile, mkdir, readdir, rename } from 'node:fs/promises'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { FakeS3 } from '../../../testing/fake-s3'
import { newAside } from '../aside'
import { otherRunPathOf } from '../conflict-name'
import { placeFile, removeFile } from '../place'
import { folderRun, LIVE, type FolderRun } from './folder-rig'

const NOTES = `${LIVE}NOTES.md`

let s3: FakeS3
let runs: FolderRun[]

const open = async (name: string): Promise<FolderRun> => {
  const run = await folderRun({ s3, name })
  runs.push(run)
  await run.pull()
  await run.flush()
  return run
}

const crashWithNotesAside = async (run: FolderRun): Promise<string> => {
  await run.stop()
  const aside = join(run.root, newAside())
  await mkdir(aside)
  await rename(run.path('NOTES.md'), join(aside, 'NOTES.md'))
  await run.restart()
  return join(aside, 'NOTES.md')
}

beforeEach(() => {
  s3 = new FakeS3()
  runs = []
  s3.put({ key: NOTES, text: 'start' })
})

afterEach(async () => {
  await Promise.all(runs.map((run) => run.stop()))
  await s3.stop()
})

describe('a daemon that dies while a file is moved aside', () => {
  it('brings the file back with what a writer added to it since', async () => {
    const run = await open('run-1')
    s3.put({ key: NOTES, text: 'newer' })
    const held = await crashWithNotesAside(run)
    await appendFile(held, ' and a late line')
    const answer = await run.pull()
    await run.flush()
    expect(await run.read('NOTES.md')).toBe('start and a late line')
    expect(await run.read(answer.conflicts[0]?.other ?? 'none')).toBe('newer')
    expect((await readdir(run.root)).filter((name) => name.startsWith('.atlas'))).toEqual([])
  })

  it('does not take the missing file for a deletion', async () => {
    const run = await open('run-1')
    await crashWithNotesAside(run)
    await run.pull()
    await run.flush()
    expect(s3.text(NOTES)).toBe('start')
    expect(await run.read('NOTES.md')).toBe('start')
  })

  it('makes no conflict of the old version when the new one was already in place', async () => {
    const run = await open('run-1')
    await crashWithNotesAside(run)
    s3.put({ key: NOTES, text: 'newer' })
    await run.write('NOTES.md', 'newer')
    expect((await run.pull()).conflicts).toEqual([])
    expect(await run.read('NOTES.md')).toBe('newer')
  })
})

describe('a write while the sync looks at the file', () => {
  it('survives in a part that was already hashed', async () => {
    const run = await open('run-1')
    await run.write('big.bin', 'a'.repeat(64 * 1024 * 1024))
    await run.stop()
    const writer = openSync(run.path('big.bin'), 'r+')
    await removeFile({
      root: run.root,
      path: 'big.bin',
      accepts: () => {
        setTimeout(() => writeSync(writer, 'EDIT', 0), 15)
        return true
      },
    })
    closeSync(writer)
    expect(await Bun.file(run.path('big.bin')).slice(0, 4).text()).toBe('EDIT')
  })

  it('keeps both files when a second write takes the name', async () => {
    const run = await open('run-1')
    await run.stop()
    let asked = 0
    const placed = await placeFile({
      root: run.root,
      path: 'NOTES.md',
      bytes: new TextEncoder().encode('newer'),
      mode: 0o644,
      accepts: () => {
        asked += 1
        writeFileSync(run.path('NOTES.md'), asked === 1 ? 'first write' : 'second write')
        return asked === 1
      },
    })
    expect(placed).toBe(false)
    expect(await run.read('NOTES.md')).toBe('second write')
    await run.restart()
    const other = (await run.flush()).conflicts[0]?.other ?? 'none'
    expect(await run.read(other)).toBe('first write')
  })
})

describe('a conflict copy whose name is taken by other bytes', () => {
  it('never lets this run replace the version before it is saved elsewhere', async () => {
    const run = await open('run-1')
    const etag = s3.put({ key: NOTES, text: 'theirs' })
    const taken = `${LIVE}${otherRunPathOf({ path: 'NOTES.md', etag, length: 8 })}`
    s3.put({ key: taken, text: 'an edited copy' })
    s3.refuse = ({ method, key }) =>
      method === 'PUT' && key.includes('.other-run-') && key !== taken
    await run.write('NOTES.md', 'mine')
    for (let pass = 0; pass < 3; pass += 1) await run.flush()
    expect(s3.text(NOTES)).toBe('theirs')

    s3.refuse = undefined
    await run.flush()
    const texts = s3.keys(LIVE).map((key) => s3.text(key))
    expect(texts.toSorted()).toEqual(['an edited copy', 'mine', 'theirs'])
  })
})
