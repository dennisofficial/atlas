import { mkdir, mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { writeFileOp } from '../write-file'

describe('writeFileOp', () => {
  let root = ''

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'atlas-write-file-'))
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  const stagedLeft = async (directory: string): Promise<string[]> =>
    (await readdir(directory)).filter((name) => name.startsWith('.atlas-'))

  it('writes the contents straight to the target when atomic is not asked for', async () => {
    const path = join(root, 'plain.txt')

    await writeFileOp({ op: { op: 'writeFile', path, content: 'plain' } })

    expect(await readdir(root)).toEqual(['plain.txt'])
  })

  it('renames the staged file onto the target and leaves nothing staged', async () => {
    const path = join(root, 'mounted.env')

    await writeFileOp({ op: { op: 'writeFile', path, content: 'A=1', atomic: true } })

    expect(await readdir(root)).toEqual(['mounted.env'])
    expect(await Bun.file(path).text()).toBe('A=1')
  })

  it('applies the mode to the target', async () => {
    const path = join(root, 'nested', 'mounted.env')
    await mkdir(join(root, 'nested'))

    await writeFileOp({ op: { op: 'writeFile', path, content: 'A=1', mode: 0o600, atomic: true } })

    expect((await stat(path)).mode & 0o777).toBe(0o600)
  })

  it('removes the staged file when the rename fails', async () => {
    const path = join(root, 'taken')
    await mkdir(path)
    await writeFile(join(path, 'occupant'), 'x')

    const failed = writeFileOp({ op: { op: 'writeFile', path, content: 'A=1', atomic: true } })

    await expect(failed).rejects.toThrow()
    expect(await stagedLeft(root)).toEqual([])
    expect(await readdir(path)).toEqual(['occupant'])
  })

  it('removes a staged file whose own write failed after creating it', async () => {
    const path = join(root, 'mounted.env')
    const failing = {
      writeFile: async (args: { path: string; bytes: Uint8Array }) => {
        await writeFile(args.path, args.bytes)
        throw new Error('no space left on device')
      },
      rename: async () => undefined,
      remove: async (args: { path: string }) => await rm(args.path, { force: true }),
    }

    await expect(
      writeFileOp({ op: { op: 'writeFile', path, content: 'A=1', atomic: true }, ops: failing }),
    ).rejects.toThrow('no space left on device')
    expect(await readdir(root)).toEqual([])
  })
})
