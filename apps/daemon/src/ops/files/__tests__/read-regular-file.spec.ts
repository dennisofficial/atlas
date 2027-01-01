import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, symlink, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { ECallFailure, MAX_READ_RESULT_BYTES, callFailureOf } from '@dltech/atlas-protocol'

import { readRegularFile, readTextFile } from '../read-regular-file'

let root = ''

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'read-regular-'))
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

const failureOf = async (path: string): Promise<ECallFailure | undefined> => {
  try {
    await readRegularFile({ path })
    return undefined
  } catch (error) {
    return callFailureOf(error).code
  }
}

describe('readRegularFile', () => {
  it('returns every byte of a large file, also through a link', async () => {
    const path = join(root, 'large.bin')
    const bytes = Buffer.alloc(5 * 1024 * 1024, 7)
    await writeFile(path, bytes)
    await symlink(path, join(root, 'link.bin'))

    expect((await readRegularFile({ path })).equals(bytes)).toBe(true)
    expect((await readRegularFile({ path: join(root, 'link.bin') })).equals(bytes)).toBe(true)
  })

  it('reads a proc file, which reports no size', async () => {
    expect((await readRegularFile({ path: '/proc/self/status' })).length).toBeGreaterThan(0)
  })

  it('returns only the range it was asked for, and less at the end of the file', async () => {
    const path = join(root, 'range.txt')
    await writeFile(path, '0123456789')

    const middle = await readRegularFile({ path, range: { offset: 3, length: 4 } })
    const last = await readRegularFile({ path, range: { offset: 8, length: 100 } })
    const past = await readRegularFile({ path, range: { offset: 50, length: 4 } })

    expect(middle.toString()).toBe('3456')
    expect(last.toString()).toBe('89')
    expect(past).toHaveLength(0)
  })

  it('reads a range of a file it refuses to read whole', async () => {
    const path = join(root, 'huge.log')
    await writeFile(path, 'start')
    await truncate(path, MAX_READ_RESULT_BYTES + 1)

    expect(await failureOf(path)).toBe(ECallFailure.InvalidInput)
    await expect(readTextFile({ path })).rejects.toThrow('a whole-file read stops at 32 MB')
    const head = await readRegularFile({ path, range: { offset: 0, length: 5 } })
    expect(head.toString()).toBe('start')
  })

  it('refuses a pipe nobody writes to, at once', async () => {
    const pipe = join(root, 'never-written')
    execFileSync('mkfifo', [pipe])

    expect(await failureOf(pipe)).toBe(ECallFailure.InvalidInput)
  })

  it('refuses a device, a directory and a missing path', async () => {
    await mkdir(join(root, 'dir'))

    expect(await failureOf('/dev/zero')).toBe(ECallFailure.InvalidInput)
    expect(await failureOf(join(root, 'dir'))).toBe(ECallFailure.IsADirectory)
    expect(await failureOf(join(root, 'missing'))).toBe(ECallFailure.NotFound)
  })
})
