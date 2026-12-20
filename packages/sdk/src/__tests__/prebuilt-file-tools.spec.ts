import { describe, expect, test } from 'bun:test'
import { mkdir, mkdtemp, readFile, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { fileTools } from '../prebuilt/file-tools'
import { PathOutsideRootError } from '../prebuilt/paths'
import { createSandboxSession } from '../sandbox/handle'
import { local } from '../sandbox/local'

const run = (tool: unknown, input: unknown): Promise<unknown> => {
  const execute = (tool as { execute?: (input: unknown, options: unknown) => Promise<unknown> })
    .execute
  if (execute === undefined) throw new Error('tool has no execute')
  return execute(input, { toolCallId: 't', messages: [], context: undefined })
}

const workspace = async (): Promise<string> => mkdtemp(join(tmpdir(), 'atlas-file-tools-'))

describe('fileTools', () => {
  test('read numbers the lines and honours offset and limit', async () => {
    const root = await workspace()
    await writeFile(join(root, 'notes.txt'), 'one\ntwo\nthree\nfour\n', 'utf8')
    const tools = fileTools({ root })

    const page = String(await run(tools['read'], { path: 'notes.txt', offset: 2, limit: 2 }))

    expect(page).toContain('two')
    expect(page).toContain('three')
    expect(page).not.toContain('four')
  })

  test('grep finds a pattern and narrows by glob', async () => {
    const root = await workspace()
    await writeFile(join(root, 'a.ts'), 'const needle = 1\n', 'utf8')
    await writeFile(join(root, 'b.md'), 'needle in prose\n', 'utf8')
    const tools = fileTools({ root })

    const hits = String(await run(tools['grep'], { pattern: 'needle', glob: '**/*.ts' }))

    expect(hits).toContain('a.ts')
    expect(hits).toContain('needle = 1')
    expect(hits).not.toContain('b.md')
  })

  test('glob lists files by pattern', async () => {
    const root = await workspace()
    await mkdir(join(root, 'nested'))
    await writeFile(join(root, 'nested', 'deep.ts'), '', 'utf8')
    await writeFile(join(root, 'top.ts'), '', 'utf8')
    await writeFile(join(root, 'skip.md'), '', 'utf8')
    const tools = fileTools({ root })

    const paths = String(await run(tools['glob'], { pattern: '**/*.ts' })).split('\n')

    expect(paths.some((path) => path.endsWith('nested/deep.ts'))).toBe(true)
    expect(paths.some((path) => path.endsWith('top.ts'))).toBe(true)
    expect(paths.every((path) => !path.endsWith('.md'))).toBe(true)
  })

  test('write creates the directories above the file', async () => {
    const root = await workspace()
    const tools = fileTools({ root })

    await run(tools['write'], { path: 'a/b/c.txt', content: 'made' })

    expect(await readFile(join(root, 'a', 'b', 'c.txt'), 'utf8')).toBe('made')
  })

  test('edit replaces one unique string', async () => {
    const root = await workspace()
    await writeFile(join(root, 'f.txt'), 'before\n', 'utf8')
    const tools = fileTools({ root })

    await run(tools['edit'], { path: 'f.txt', oldString: 'before', newString: 'after' })

    expect(await readFile(join(root, 'f.txt'), 'utf8')).toBe('after\n')
  })

  test('edit refuses a string that is absent or not unique', async () => {
    const root = await workspace()
    await writeFile(join(root, 'f.txt'), 'same same\n', 'utf8')
    const tools = fileTools({ root })

    await expect(
      run(tools['edit'], { path: 'f.txt', oldString: 'gone', newString: 'x' }),
    ).rejects.toThrow()
    await expect(
      run(tools['edit'], { path: 'f.txt', oldString: 'same', newString: 'x' }),
    ).rejects.toThrow()
  })

  test('refuses an absolute path outside the root and a parent escape', async () => {
    const root = await workspace()
    const outside = await workspace()
    await writeFile(join(outside, 'secret.txt'), 'secret', 'utf8')
    const tools = fileTools({ root })

    await expect(run(tools['read'], { path: join(outside, 'secret.txt') })).rejects.toBeInstanceOf(
      PathOutsideRootError,
    )
    await expect(run(tools['read'], { path: '../secret.txt' })).rejects.toBeInstanceOf(
      PathOutsideRootError,
    )
  })

  test('refuses a symlink that leaves the root', async () => {
    const root = await workspace()
    const outside = await workspace()
    await writeFile(join(outside, 'secret.txt'), 'secret', 'utf8')
    await symlink(join(outside, 'secret.txt'), join(root, 'link.txt'))
    const tools = fileTools({ root })

    await expect(run(tools['read'], { path: 'link.txt' })).rejects.toBeInstanceOf(
      PathOutsideRootError,
    )
  })

  test('a refused write path leaves no unhandled rejection', async () => {
    const root = await workspace()
    const tools = fileTools({ root })
    const rejections: unknown[] = []
    const record = (reason: unknown): void => {
      rejections.push(reason)
    }
    process.on('unhandledRejection', record)
    try {
      await expect(run(tools['write'], { path: '../e1.txt', content: 'x' })).rejects.toThrow()
      await expect(
        run(tools['edit'], { path: '../e1.txt', oldString: 'x', newString: 'y' }),
      ).rejects.toThrow()
      await expect(
        run(tools['multi_edit'], {
          path: '../e1.txt',
          edits: [{ oldString: 'x', newString: 'y' }],
        }),
      ).rejects.toThrow()
      await new Promise((resolve) => setTimeout(resolve, 50))
    } finally {
      process.off('unhandledRejection', record)
    }

    expect(rejections).toHaveLength(0)
  })

  test('a write into a read root names the requested path', async () => {
    const root = await workspace()
    const grants = await workspace()
    await writeFile(join(grants, 'grant.txt'), 'granted', 'utf8')
    const sandbox = createSandboxSession({
      provider: local({ workspaceRoot: root, readRoots: [grants] }),
      sessionId: 'read-root',
      workspaceDirectory: root,
    })
    const tools = fileTools({ sandbox })

    try {
      const failure = run(tools['write'], {
        path: join(grants, 'grant.txt'),
        content: 'nope',
      }).catch((error: Error) => error)

      const error = await failure
      expect(error).toBeInstanceOf(PathOutsideRootError)
      expect((error as Error).message).toContain(join(grants, 'grant.txt'))
      expect((error as Error).message).not.toContain('atlas-partial')
    } finally {
      await sandbox.close()
    }
  })
})
