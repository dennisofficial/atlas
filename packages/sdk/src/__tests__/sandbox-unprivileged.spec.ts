import { describe, expect, test } from 'bun:test'
import { chmod, mkdtemp, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { bashTool } from '../prebuilt/bash'
import { bytesOf } from '../sandbox/host'
import { createSandbox } from '../sandbox/handle'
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

describe('unprivileged sandbox', () => {
  test('the child sees only the explicit environment', async () => {
    const root = await workspace()
    process.env.ATLAS_SANDBOX_PARENT_MARKER = 'secret'
    const sandbox = createSandbox({
      provider: unprivileged({ uid: 65534, gid: 65534, workspaceRoot: root, env: { FOO: 'bar' } }),
      sessionId: 'unpriv',
    })
    const { bash } = bashTool({ sandbox })

    const output = String(
      await run(bash, {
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
    const sandbox = createSandbox({
      provider: unprivileged({ uid: 65534, gid: 65534, workspaceRoot: root }),
      sessionId: 'unpriv',
    })

    const output = String(await run(bashTool({ sandbox }).bash, { command: 'pwd' }))

    expect(output).toContain(root)
  })

  test.skipIf(process.getuid?.() !== 0)('a command runs as the configured uid', async () => {
    const root = await workspace()
    const sandbox = createSandbox({
      provider: unprivileged({ uid: 65534, gid: 65534, workspaceRoot: root }),
      sessionId: 'unpriv',
    })

    const output = String(await run(bashTool({ sandbox }).bash, { command: 'id -u' }))

    expect(output).toContain('65534')
  })

  test.skipIf(process.getuid?.() !== 0)('a written file belongs to the sandbox uid', async () => {
    const root = await workspace()
    const sandbox = createSandbox({
      provider: unprivileged({ uid: 65534, gid: 65534, workspaceRoot: root }),
      sessionId: 'unpriv',
    })

    await (await sandbox.connection()).writeFiles({
      files: [{ path: join(root, 'owned.txt'), content: new TextEncoder().encode('x') }],
    })

    expect((await stat(join(root, 'owned.txt'))).uid).toBe(65534)
  })

  test('file reads stay inside the workspace', async () => {
    const root = await workspace()
    await writeFile(join(root, 'inside.txt'), 'inside', 'utf8')
    const sandbox = createSandbox({
      provider: unprivileged({ uid: 65534, gid: 65534, workspaceRoot: root }),
      sessionId: 'unpriv',
    })

    const bytes = await (await sandbox.connection()).readFile({ path: join(root, 'inside.txt') })

    expect(new TextDecoder().decode((await bytesOf(bytes)) ?? new Uint8Array())).toBe('inside')
  })
})
