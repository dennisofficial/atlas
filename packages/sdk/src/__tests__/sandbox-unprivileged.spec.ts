import { describe, expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { chmod, mkdtemp, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { bashTool } from '../prebuilt/bash'
import { fileTools } from '../prebuilt/file-tools'
import { PathOutsideRootError } from '../prebuilt/paths'
import { createSandboxSession } from '../sandbox/handle'
import { unprivileged } from '../sandbox/unprivileged'

const run = (tool: unknown, input: unknown): Promise<unknown> => {
  const execute = (tool as { execute?: (input: unknown, options: unknown) => Promise<unknown> })
    .execute
  if (execute === undefined) throw new Error('tool has no execute')
  return execute(input, { toolCallId: 't', messages: [], context: undefined })
}

const workspace = async (): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), 'atlas-sandbox-unpriv-'))
  await chmod(root, 0o777)
  return root
}

const sessionOf = async (root: string, env?: Record<string, string>) =>
  createSandboxSession({
    provider: unprivileged({
      uid: 65534,
      gid: 65534,
      workspaceRoot: root,
      env,
      ...(process.getuid?.() === 0 ? {} : { isolate: false }),
    }),
    sessionId: 'unpriv',
    workspaceDirectory: root,
  })

describe('unprivileged sandbox', () => {
  test('the child sees only the explicit environment', async () => {
    const root = await workspace()
    process.env.ATLAS_SANDBOX_PARENT_MARKER = 'secret'
    const sandbox = await sessionOf(root, { FOO: 'bar' })

    const output = String(
      await run(bashTool({ sandbox }).bash, {
        command:
          'printf "%s\\n" "$FOO"; printenv ATLAS_SANDBOX_PARENT_MARKER || echo marker-missing',
      }),
    )

    expect(output).toContain('bar')
    expect(output).toContain('marker-missing')
    delete process.env.ATLAS_SANDBOX_PARENT_MARKER
  })

  test('commands start in the workspace root', async () => {
    const root = await workspace()
    const sandbox = await sessionOf(root)

    const output = String(await run(bashTool({ sandbox }).bash, { command: 'pwd' }))

    expect(output).toContain(root)
  })

  test.skipIf(process.getuid?.() !== 0)('a command runs as the configured uid', async () => {
    const root = await workspace()
    const sandbox = await sessionOf(root)

    const output = String(await run(bashTool({ sandbox }).bash, { command: 'id -u' }))

    expect(output).toContain('65534')
  })

  test.skipIf(process.getuid?.() !== 0)('every executable runs as the configured uid', async () => {
    const root = await workspace()
    const sandbox = await sessionOf(root)

    const handle = (await sandbox.processes()).spawn({ cmd: ['id', '-u'], cwd: root })
    const output = await new Response(handle.stdout).text()

    expect(output.trim()).toBe('65534')
  })

  test.skipIf(process.getuid?.() === 0)('refuses to run when it cannot switch the uid', () => {
    expect(() => unprivileged({ uid: 65534, gid: 65534 })).toThrow('root')
  })

  test.skipIf(process.getuid?.() !== 0)('a written file belongs to the sandbox uid', async () => {
    const root = await workspace()
    const sandbox = await sessionOf(root)

    await (await sandbox.files()).writeFile({ path: join(root, 'owned.txt'), content: 'x' })

    expect((await stat(join(root, 'owned.txt'))).uid).toBe(65534)
  })

  test('file tools stay inside the workspace', async () => {
    const root = await workspace()
    await writeFile(join(root, 'inside.txt'), 'inside', 'utf8')
    const sandbox = await sessionOf(root)
    const tools = fileTools({ sandbox })

    expect(String(await run(tools['read'], { path: join(root, 'inside.txt') }))).toContain('inside')
    await expect(run(tools['read'], { path: '../outside.txt' })).rejects.toThrow('outside')
  })

  test.skipIf(process.getuid?.() !== 0)(
    'write creates a new file and a new nested file',
    async () => {
      const root = await workspace()
      const sandbox = await sessionOf(root)
      const tools = fileTools({ sandbox })

      const created = String(await run(tools['write'], { path: 'new.txt', content: 'fresh' }))
      const nested = String(await run(tools['write'], { path: 'a/b/new.txt', content: 'deep' }))

      expect(created).toContain('File created successfully')
      expect(nested).toContain('File created successfully')
      expect((await stat(join(root, 'new.txt'))).uid).toBe(65534)
      expect((await stat(join(root, 'a', 'b', 'new.txt'))).uid).toBe(65534)
    },
  )

  test.skipIf(process.getuid?.() !== 0)(
    'a finished program exits without closing the session',
    async () => {
      const root = await workspace()
      const source = join(import.meta.dir, '..', 'sandbox', 'index.ts')
      const script = [
        `import { createSandboxSession, unprivileged } from ${JSON.stringify(`file://${source}`)}`,
        `const session = createSandboxSession({ provider: unprivileged({ uid: 65534, gid: 65534, workspaceRoot: ${JSON.stringify(root)} }), sessionId: 'exit', workspaceDirectory: ${JSON.stringify(root)} })`,
        `await (await session.files()).readDirectory({ path: ${JSON.stringify(root)} })`,
        "console.log('done')",
      ].join('\n')

      const child = spawnSync(process.execPath, ['-e', script], {
        encoding: 'utf8',
        timeout: 15_000,
      })

      expect(child.stdout).toContain('done')
      expect(child.status).toBe(0)
    },
    20_000,
  )

  test.skipIf(process.getuid?.() !== 0)(
    'a symlink escape throws PathOutsideRootError',
    async () => {
      const root = await workspace()
      const outside = join(await workspace(), 'secret.txt')
      await writeFile(outside, 'secret', 'utf8')
      await symlink(outside, join(root, 'link.txt'))
      const sandbox = await sessionOf(root)
      const tools = fileTools({ sandbox })

      await expect(run(tools['read'], { path: 'link.txt' })).rejects.toBeInstanceOf(
        PathOutsideRootError,
      )
    },
  )
})
