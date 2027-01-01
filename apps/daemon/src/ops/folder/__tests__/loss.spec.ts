import { writeFileSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { FakeS3 } from '../../../testing/fake-s3'
import { quiet, waitUntil } from '../../watch/__tests__/watch-rig'
import { placeFile, removeFile } from '../place'
import { folderRun, LIVE, PREFIX, type FolderRun } from './folder-rig'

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

const conflictBetween = async (): Promise<{ left: FolderRun; right: FolderRun; other: string }> => {
  const [left, right] = [await open('run-1'), await open('run-2')]
  await right.write('NOTES.md', 'right')
  await right.flush()
  await left.write('NOTES.md', 'left')
  const other = (await left.flush()).conflicts[0]?.other ?? 'none'
  await right.pull()
  return { left, right, other }
}

beforeEach(() => {
  s3 = new FakeS3()
  runs = []
  s3.put({ key: `${LIVE}NOTES.md`, text: 'start' })
})

afterEach(async () => {
  await Promise.all(runs.map((run) => run.stop()))
  await s3.stop()
})

describe('a conflict copy that the other run already merged away', () => {
  const mergeToRight = async (args: { right: FolderRun; other: string }): Promise<void> => {
    await args.right.write('NOTES.md', 'right')
    await Bun.file(args.right.path(args.other)).delete()
    await args.right.flush()
    expect(savedTexts()).toEqual(['right'])
  }

  it('is saved again before this run replaces that version', async () => {
    const { left, right, other } = await conflictBetween()
    await mergeToRight({ right, other })
    await left.write('NOTES.md', 'left again')
    await left.flush()
    await left.pull()
    await left.flush()
    expect(savedTexts()).toEqual(['left again', 'right'])
  })

  it('survives a run that deletes the earlier copy just before the replacement', async () => {
    const { left, right, other } = await conflictBetween()
    await right.write('NOTES.md', 'right')
    await right.flush()
    await quiet(700)
    await left.write('NOTES.md', 'left again')
    let isMerged = false
    s3.before = async ({ method, key }) => {
      const isCopied = s3.calls.some((call) => call.method === 'PUT' && call.status === 412)
      if (isMerged || !isCopied || method !== 'PUT' || key !== `${LIVE}NOTES.md`) return
      isMerged = true
      await Bun.file(right.path(other)).delete()
      await right.flush()
    }
    s3.calls.length = 0
    await left.flush()
    await left.pull()
    await right.pull()
    await Promise.all([left.flush(), right.flush()])
    expect(isMerged).toBe(true)
    expect(s3.text(`${LIVE}${other}`)).toBeUndefined()
    expect(savedTexts()).toEqual(['left again', 'right'])
  })

  it('is checked again when the upload after it failed and the other run merged', async () => {
    const [left, right] = [await open('run-1'), await open('run-2')]
    await Promise.all([left.flush(), right.flush()])
    await right.write('NOTES.md', 'right')
    await right.flush()
    await quiet(700)
    let isSaved = false
    s3.before = ({ method, key }) => {
      if (method === 'PUT' && key.includes('.other-run-')) isSaved = true
    }
    s3.refuse = ({ method, key }) => isSaved && method === 'PUT' && key === `${LIVE}NOTES.md`
    await left.write('NOTES.md', 'left')
    await left.flush()
    const other = (await right.pull()).conflicts[0]?.other ?? 'none'
    await Bun.file(right.path(other)).delete()
    await right.flush()
    expect(savedTexts()).toEqual(['right'])
    s3.refuse = undefined
    await left.flush()
    expect(savedTexts()).toEqual(['left', 'right'])
  })

  it('is kept when the pull finds the conflict', async () => {
    const { left, right, other } = await conflictBetween()
    await left.flush()
    await quiet(700)
    await mergeToRight({ right, other })
    await left.write('NOTES.md', 'left again')
    await left.pull()
    await left.flush()
    expect(savedTexts()).toEqual(['left again', 'right'])
  })
})

describe('a file that changes at the last moment', () => {
  const secondAnswer = (args: { run: FolderRun; text: string }) => {
    let asked = 0
    return (md5: string | null): boolean => {
      asked += 1
      if (asked === 1) {
        writeFileSync(args.run.path('NOTES.md'), args.text)
        return true
      }
      return md5 === null
    }
  }

  it('is put back when it changed between the check and the delete', async () => {
    const run = await open('run-1')
    await run.stop()
    const accepts = secondAnswer({ run, text: 'typed just now' })
    await removeFile({ root: run.root, path: 'NOTES.md', accepts })
    expect(await run.read('NOTES.md')).toBe('typed just now')
  })

  it('is put back when it changed between the check and the replacement', async () => {
    const run = await open('run-1')
    await run.stop()
    const placed = await placeFile({
      root: run.root,
      path: 'NOTES.md',
      bytes: new TextEncoder().encode('newer'),
      mode: 0o644,
      accepts: secondAnswer({ run, text: 'typed just now' }),
    })
    expect(placed).toBe(false)
    expect(await run.read('NOTES.md')).toBe('typed just now')
  })
})

describe('names and shapes', () => {
  it('keeps a file whose name only looks like a staged one', async () => {
    const run = await open('run-1')
    await run.write('.atlas-folder-notes.md', 'mine')
    await run.write('.atlas-plan.tmp', 'mine too')
    await run.flush()
    await run.pull()
    await run.flush()
    expect(await run.read('.atlas-folder-notes.md')).toBe('mine')
    expect(s3.text(`${LIVE}.atlas-folder-notes.md`)).toBe('mine')
    expect(s3.text(`${LIVE}.atlas-plan.tmp`)).toBe('mine too')
  })

  it('names a file that cannot be placed because a directory has its name', async () => {
    const run = await open('run-1')
    await mkdir(run.path('plan'))
    await writeFile(run.path('plan/a.md'), 'a')
    s3.put({ key: `${LIVE}plan`, text: 'a file' })
    const answer = await run.pull()
    expect(answer.unsaved).toMatchObject([{ path: 'plan' }])
    expect(answer.unsaved[0]?.reason).toContain('same name')
    await run.flush()
    expect(s3.text(`${LIVE}plan`)).toBe('a file')
    expect(s3.text(`${LIVE}plan/a.md`)).toBe('a')
  })
})

describe('what a sync reports and repeats', () => {
  it('still names a file that is not saved when the next pull works', async () => {
    const run = await open('run-1')
    await run.flush()
    s3.refuse = ({ method }) => method === 'PUT'
    await run.write('NOTES.md', 'mine')
    await run.flush()
    const answer = await run.pull()
    expect(answer.pulled).toBe(true)
    expect(answer.unsaved.map(({ path }) => path)).toEqual(['NOTES.md'])
  })

  it('does not queue a pass for each change while the store is slow', async () => {
    const run = await open('run-1')
    await run.flush()
    let release = (): void => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    let puts = 0
    s3.before = async ({ method }) => {
      if (method !== 'PUT') return
      puts += 1
      await gate
    }
    await run.write('slow.txt', 'one')
    await waitUntil(() => puts === 1, 5_000)
    const saves = Array.from({ length: 20 }, () => run.flush(50))
    await Promise.all(saves)
    const before = s3.calls.length
    release()
    await run.flush()
    expect(s3.calls.length - before).toBeLessThan(5)
  })

  it('keeps the first copy of a snapshot that was cut off and taken again', async () => {
    s3.put({ key: `${PREFIX}snapshots/run-9/NOTES.md`, text: 'as the run found it' })
    const run = await open('run-9')
    await run.flush()
    expect(s3.text(`${PREFIX}snapshots/run-9/NOTES.md`)).toBe('as the run found it')
  })

  it('deletes nothing when a listing is cut short', async () => {
    const run = await open('run-1')
    await run.flush()
    s3.cutListing = true
    expect(await run.pull()).toMatchObject({ pulled: false })
    expect(await run.read('NOTES.md')).toBe('start')
  })
})
