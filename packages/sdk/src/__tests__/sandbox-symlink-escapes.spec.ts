import { describe, expect, test } from 'bun:test'
import { chmod, lchown, mkdtemp, readFile, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { fileTools } from '../prebuilt/file-tools'
import { createSandboxSession } from '../sandbox/handle'
import { local } from '../sandbox/local'
import type { SandboxSession } from '../sandbox/types'
import { unprivileged } from '../sandbox/unprivileged'

const directory = async (): Promise<string> => {
  const path = await mkdtemp(join(tmpdir(), 'atlas-escape-'))
  await chmod(path, 0o777)
  return path
}

const run = (tool: unknown, input: unknown): Promise<unknown> => {
  const execute = (tool as { execute?: (input: unknown, options: unknown) => Promise<unknown> })
    .execute
  if (execute === undefined) throw new Error('tool has no execute')
  return execute(input, { toolCallId: 't', messages: [], context: undefined })
}

const localOf = (root: string): SandboxSession =>
  createSandboxSession({
    provider: local({ workspaceRoot: root }),
    sessionId: 'escape-local',
    workspaceDirectory: root,
  })

const unprivilegedOf = (root: string): SandboxSession =>
  createSandboxSession({
    provider: unprivileged({ uid: 65534, gid: 65534, workspaceRoot: root }),
    sessionId: 'escape-uid',
    workspaceDirectory: root,
  })

const textOutside = async (path: string): Promise<string | undefined> =>
  readFile(path, 'utf8').catch(() => undefined)

const writeThroughDangling = async (sandbox: SandboxSession): Promise<void> => {
  const files = await sandbox.files()
  await files.writeFile({ path: join(await sandbox.root(), 'dangling.txt'), content: 'escaped' })
}

describe('local sandbox confinement', () => {
  test('a dangling in-root symlink writes nothing outside the root', async () => {
    const root = await directory()
    const outside = join(await directory(), 'new.txt')
    await symlink(outside, join(root, 'dangling.txt'))
    const sandbox = localOf(root)
    try {
      await writeThroughDangling(sandbox).catch(() => undefined)
      expect(await textOutside(outside)).toBeUndefined()
    } finally {
      await sandbox.close()
    }
  })

  test('a pre-existing atomic temp symlink cannot redirect the write', async () => {
    const root = await directory()
    const target = join(root, 'new.txt')
    const outside = join(await directory(), 'outside.txt')
    await writeFile(outside, 'untouched')
    const sandbox = localOf(root)
    try {
      const files = await sandbox.files()
      await files.stat({ path: root })
      await symlink(outside, `${target}.tmp-${process.pid}`)
      await files
        .writeFile({ path: target, content: 'escaped', atomic: true })
        .catch(() => undefined)
      expect(await textOutside(outside)).toBe('untouched')
      expect(await textOutside(target)).toBe('escaped')
    } finally {
      await sandbox.close()
    }
  })

  test('an in-root symlink still writes its target inside the root', async () => {
    const root = await directory()
    const real = join(root, 'real.txt')
    await symlink(real, join(root, 'link.txt'))
    const sandbox = localOf(root)
    try {
      const files = await sandbox.files()
      await files.writeFile({ path: join(root, 'link.txt'), content: 'inside' })
      expect(await textOutside(real)).toBe('inside')
    } finally {
      await sandbox.close()
    }
  })

  test('grep does not follow an in-root symlink outside the root', async () => {
    const root = await directory()
    const outsideDirectory = await directory()
    await writeFile(join(outsideDirectory, 'outside.txt'), 'OUTSIDE_CONTENT')
    await symlink(outsideDirectory, join(root, 'escape'))
    await writeFile(join(root, 'inside.txt'), 'INSIDE_CONTENT')
    const sandbox = localOf(root)
    try {
      const result = String(
        await run(fileTools({ sandbox })['grep'], { pattern: 'CONTENT', path: root }),
      )
      expect(result).not.toContain('OUTSIDE_CONTENT')
      expect(result).toContain('INSIDE_CONTENT')
    } finally {
      await sandbox.close()
    }
  })

  test('the file listing does not walk an in-root symlink outside the root', async () => {
    const root = await directory()
    const outsideDirectory = await directory()
    await writeFile(join(outsideDirectory, 'outside.txt'), 'OUTSIDE_CONTENT')
    await symlink(outsideDirectory, join(root, 'escape'))
    await writeFile(join(root, 'inside.txt'), 'INSIDE_CONTENT')
    const sandbox = localOf(root)
    try {
      const files = await sandbox.files()
      expect(await files.glob({ pattern: '**/*', cwd: root })).toEqual([join(root, 'inside.txt')])
    } finally {
      await sandbox.close()
    }
  })
})

describe.skipIf(process.getuid?.() !== 0)('unprivileged sandbox confinement', () => {
  const linkOutside = async (args: { path: string; target: string }): Promise<void> => {
    await symlink(args.target, args.path)
    await lchown(args.path, 65534, 65534)
  }

  test('a dangling in-root symlink writes nothing outside the root', async () => {
    const root = await directory()
    const outside = join(await directory(), 'new.txt')
    await linkOutside({ path: join(root, 'dangling.txt'), target: outside })
    const sandbox = unprivilegedOf(root)
    try {
      await writeThroughDangling(sandbox).catch(() => undefined)
      expect(await textOutside(outside)).toBeUndefined()
    } finally {
      await sandbox.close()
    }
  })

  test('a pre-existing atomic temp symlink cannot redirect the write', async () => {
    const root = await directory()
    const target = join(root, 'new.txt')
    const outsideDirectory = await directory()
    const outside = join(outsideDirectory, 'outside.txt')
    await writeFile(outside, 'untouched', { mode: 0o666 })
    await chmod(outside, 0o666)
    const sandbox = unprivilegedOf(root)
    try {
      const files = await sandbox.files()
      await files.stat({ path: root })
      const child = (files as unknown as { child: { pid: number } }).child
      await linkOutside({ path: `${target}.tmp-${child.pid}`, target: outside })
      await files
        .writeFile({ path: target, content: 'escaped', atomic: true })
        .catch(() => undefined)
      expect(await textOutside(outside)).toBe('untouched')
      expect(await textOutside(target)).toBe('escaped')
    } finally {
      await sandbox.close()
    }
  })

  test('an in-root symlink still writes its target inside the root', async () => {
    const root = await directory()
    const real = join(root, 'real.txt')
    await linkOutside({ path: join(root, 'link.txt'), target: real })
    const sandbox = unprivilegedOf(root)
    try {
      const files = await sandbox.files()
      await files.writeFile({ path: join(root, 'link.txt'), content: 'inside' })
      expect(await textOutside(real)).toBe('inside')
    } finally {
      await sandbox.close()
    }
  })

  test('grep does not follow an in-root symlink outside the root', async () => {
    const root = await directory()
    const outsideDirectory = await directory()
    await writeFile(join(outsideDirectory, 'outside.txt'), 'OUTSIDE_CONTENT', { mode: 0o644 })
    await writeFile(join(root, 'inside.txt'), 'INSIDE_CONTENT')
    await linkOutside({ path: join(root, 'escape'), target: outsideDirectory })
    const sandbox = unprivilegedOf(root)
    try {
      const result = String(
        await run(fileTools({ sandbox })['grep'], { pattern: 'CONTENT', path: root }),
      )
      expect(result).not.toContain('OUTSIDE_CONTENT')
      expect(result).toContain('INSIDE_CONTENT')
    } finally {
      await sandbox.close()
    }
  })
})
