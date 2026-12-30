import { mkdir, mkdtemp, rm, stat, symlink, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { EProcessOutcome, type ProcessHandle, type SpawnCommand } from '@dltech/atlas-core'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { scanContextDir, type ContextScanner } from '../daemon-context'

const textStream = (text: string): ReadableStream<Uint8Array> => {
  const body = new Response(text).body
  if (body === null) throw new Error('the response has no body')
  return body
}

const answering = (args: { stdout: string; code: number }): ContextScanner => ({
  spawn: (): ProcessHandle => ({
    stdout: textStream(args.stdout),
    stderr: textStream(''),
    exited: Promise.resolve(args.code),
    outcome: Promise.resolve({ kind: EProcessOutcome.Exited, code: args.code }),
    terminate: () => {},
  }),
})

const realShell: ContextScanner = {
  spawn: ({ cmd, cwd }: SpawnCommand): ProcessHandle => {
    const child = Bun.spawn([...cmd], { cwd, stdout: 'pipe', stderr: 'pipe' })
    return {
      stdout: child.stdout,
      stderr: child.stderr,
      exited: child.exited,
      outcome: child.exited.then((code) => ({ kind: EProcessOutcome.Exited, code })),
      terminate: () => child.kill(),
    }
  },
}

describe('scanContextDir over one command', () => {
  it('reads the path, the size and the time of each file', async () => {
    const scanner = answering({
      stdout:
        '1700000002.5000000000 1700000001.2345678900 9 sub dir/new\nline.md\0' +
        '1700000000.0000000000 1700000000.0000000000 4 notes.md\0',
      code: 0,
    })

    expect(await scanContextDir({ processes: scanner, root: '/context' })).toEqual({
      files: [
        { path: 'sub dir/new\nline.md', size: 9, mtimeMs: 1_700_000_001_234.5679 },
        { path: 'notes.md', size: 4, mtimeMs: 1_700_000_000_000 },
      ],
      capped: false,
      complete: true,
      missing: false,
    })
  })

  it('reports an incomplete scan when the command could not read everything', async () => {
    const scanner = answering({ stdout: '1.0 1.0 4 notes.md\0', code: 1 })

    const scan = await scanContextDir({ processes: scanner, root: '/context' })

    expect(scan.files).toHaveLength(1)
    expect(scan.complete).toBe(false)
    expect(scan.capped).toBe(false)
  })

  it('throws when the command failed and named no file', async () => {
    const scanner = answering({ stdout: '', code: 1 })

    await expect(scanContextDir({ processes: scanner, root: '/context' })).rejects.toThrow(
      'the scan of /context exited 1',
    )
  })
})

describe.skipIf(process.platform !== 'linux')('scanContextDir on a real folder', () => {
  let root = ''

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'atlas-context-scan-'))
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  const put = async (args: { path: string; text: string }): Promise<void> => {
    const path = join(root, args.path)
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, args.text)
  }

  it('matches the time and the size that a stat of the file reports', async () => {
    await put({ path: 'a.md', text: 'one' })
    await put({ path: 'deep/er/b é.md', text: 'three' })
    await utimes(join(root, 'a.md'), 1_600_000_000.123, 1_600_000_000.123)

    const scan = await scanContextDir({ processes: realShell, root })

    expect(scan.complete).toBe(true)
    expect(scan.files.map((file) => file.path).sort()).toEqual(['a.md', 'deep/er/b é.md'])
    for (const file of scan.files) {
      const info = await stat(join(root, file.path))
      expect(file).toEqual({ path: file.path, size: info.size, mtimeMs: info.mtimeMs })
    }
  })

  it('keeps the newest files at the limit, even one that carries an old time', async () => {
    for (let index = 0; index < 5; index += 1) await put({ path: `old-${index}.md`, text: 'x' })
    await Bun.sleep(20)
    await put({ path: 'deep/copied.md', text: 'y' })
    await utimes(join(root, 'deep/copied.md'), 1, 1)

    const scan = await scanContextDir({ processes: realShell, root, limit: 3 })

    expect(scan.files).toHaveLength(3)
    expect(scan.files[0]?.path).toBe('deep/copied.md')
    expect(scan.capped).toBe(true)
    expect(scan.complete).toBe(false)
  })

  it('answers no files for an empty folder and skips a symbolic link', async () => {
    await symlink('/etc/hosts', join(root, 'link'))

    expect(await scanContextDir({ processes: realShell, root })).toEqual({
      files: [],
      capped: false,
      complete: true,
      missing: false,
    })
  })

  it('reports a missing folder instead of a failed or a complete scan', async () => {
    expect(await scanContextDir({ processes: realShell, root: join(root, 'missing') })).toEqual({
      files: [],
      capped: false,
      complete: false,
      missing: true,
    })
  })
})
