import { describe, expect, test } from 'bun:test'
import { chmod, mkdir, mkdtemp, readdir, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { fileTools } from '../prebuilt/file-tools'
import { sandboxFiles } from '../sandbox/files-adapter'
import { createSandboxSession } from '../sandbox/handle'
import { local } from '../sandbox/local'
import { unprivileged } from '../sandbox/unprivileged'

const run = (tool: unknown, input: unknown): Promise<unknown> => {
  const execute = (tool as { execute?: (input: unknown, options: unknown) => Promise<unknown> })
    .execute
  if (execute === undefined) throw new Error('tool has no execute')
  return execute(input, { toolCallId: 't', messages: [], context: undefined })
}

const directory = async (mode: number): Promise<string> => {
  const path = await mkdtemp(join(tmpdir(), 'atlas-read-root-'))
  await chmod(path, mode)
  return path
}

const sandboxOf = async (args: {
  workspaceRoot: string
  readRoots: readonly string[]
}): Promise<ReturnType<typeof createSandboxSession>> =>
  createSandboxSession({
    provider: local({ workspaceRoot: args.workspaceRoot, readRoots: args.readRoots }),
    sessionId: 'read-roots',
    workspaceDirectory: args.workspaceRoot,
  })

describe('read roots', () => {
  test('a file in a read root is readable through read, grep and glob', async () => {
    const workspaceRoot = await directory(0o777)
    const readRoot = await directory(0o755)
    const grant = join(readRoot, 'grant.txt')
    await writeFile(grant, 'GRANT_TOKEN=abc123', 'utf8')
    await writeFile(join(workspaceRoot, 'inside.txt'), 'inside', 'utf8')
    const sandbox = await sandboxOf({ workspaceRoot, readRoots: [readRoot] })
    const tools = fileTools({ sandbox })

    expect(String(await run(tools['read'], { path: grant }))).toContain('GRANT_TOKEN=abc123')
    expect(String(await run(tools['grep'], { pattern: 'GRANT_TOKEN', path: readRoot }))).toContain(
      grant,
    )
    expect(String(await run(tools['glob'], { pattern: '**/*.txt', path: readRoot }))).toContain(
      grant,
    )
    expect(await sandboxFiles({ sandbox }).readText(grant)).toContain('GRANT_TOKEN=abc123')
    await sandbox.close()
  })

  test('writing into a read root fails and names the requested path', async () => {
    const workspaceRoot = await directory(0o777)
    const readRoot = await directory(0o755)
    const sandbox = await sandboxOf({ workspaceRoot, readRoots: [readRoot] })
    const tools = fileTools({ sandbox })
    const requested = join(readRoot, 'new.txt')

    const error = await run(tools['write'], { path: requested, content: 'x' }).catch(
      (failure: Error) => failure,
    )

    expect((error as Error).message).toContain(requested)
    expect((error as Error).message).not.toContain('atlas-partial')
    await sandbox.close()
  })

  test('a workspace path passes through when the workspace is nested under the project directory', async () => {
    const project = await directory(0o777)
    const workspaceRoot = join(project, 'box', 'ws')
    await mkdir(workspaceRoot, { recursive: true })
    const instruction = join(workspaceRoot, 'AGENTS.md')
    await writeFile(instruction, 'Use Bun', 'utf8')
    const sandbox = await sandboxOf({ workspaceRoot, readRoots: [] })

    const files = sandboxFiles({ sandbox, projectDirectory: project })

    expect(await files.readText(instruction)).toBe('Use Bun')
    await sandbox.close()
  })

  test('a symlink from a read root to outside fails', async () => {
    const workspaceRoot = await directory(0o777)
    const readRoot = await directory(0o755)
    const outside = await directory(0o755)
    const secret = join(outside, 'secret.txt')
    await writeFile(secret, 'outside-secret', 'utf8')
    await symlink(secret, join(readRoot, 'link.txt'))
    const sandbox = await sandboxOf({ workspaceRoot, readRoots: [readRoot] })
    const tools = fileTools({ sandbox })

    await expect(run(tools['read'], { path: join(readRoot, 'link.txt') })).rejects.toThrow(
      'outside',
    )
    await sandbox.close()
  })
})

describe.skipIf(process.getuid?.() !== 0)('unprivileged file operations', () => {
  const unprivilegedOf = async (args: { workspaceRoot: string; readRoots?: readonly string[] }) =>
    createSandboxSession({
      provider: unprivileged({
        uid: 65534,
        gid: 65534,
        workspaceRoot: args.workspaceRoot,
        ...(args.readRoots === undefined ? {} : { readRoots: args.readRoots }),
      }),
      sessionId: 'unpriv-files',
      workspaceDirectory: args.workspaceRoot,
    })

  test('a root-owned 0400 file is unreadable through read, grep and glob', async () => {
    const root = await directory(0o777)
    const secret = join(root, 'root-secret.txt')
    await writeFile(secret, 'ROOT_ONLY_VALUE', { encoding: 'utf8', mode: 0o400 })
    await chmod(secret, 0o400)
    const other = join(root, 'open.txt')
    await writeFile(other, 'open value', 'utf8')
    await chmod(other, 0o644)
    const sandbox = await unprivilegedOf({ workspaceRoot: root })
    const tools = fileTools({ sandbox })

    await expect(run(tools['read'], { path: secret })).rejects.toThrow()
    const grep = await run(tools['grep'], { pattern: 'ROOT_ONLY_VALUE', path: root }).then(
      String,
      (error: unknown) => (error instanceof Error ? error.message : String(error)),
    )
    expect(grep).not.toContain('ROOT_ONLY_VALUE')
    expect(String(await run(tools['glob'], { pattern: '**/*', path: root }))).not.toContain(
      'root-secret.txt',
    )
    expect(String(await run(tools['read'], { path: other }))).toContain('open value')
    await sandbox.close()
  })

  test('a new file in a root-owned workspace names the target and the owning uid', async () => {
    const root = await directory(0o755)
    const target = join(root, 'made.txt')
    const sandbox = await unprivilegedOf({ workspaceRoot: root })
    const tools = fileTools({ sandbox })

    const failure: unknown = await run(tools['write'], { path: target, content: 'x' }).catch(
      (error: unknown) => error,
    )

    expect((failure as Error).message).toContain(target)
    expect((failure as Error).message).toContain('uid 0')
    expect((failure as Error).message).not.toContain('atlas-partial')
    await sandbox.close()
  })

  test('a root-owned file cannot be overwritten', async () => {
    const root = await directory(0o777)
    const secret = join(root, 'root-secret.txt')
    await writeFile(secret, 'root', { encoding: 'utf8', mode: 0o600 })
    await chmod(secret, 0o600)
    const sandbox = await unprivilegedOf({ workspaceRoot: root })
    const tools = fileTools({ sandbox })

    await expect(run(tools['write'], { path: secret, content: 'mine' })).rejects.toThrow()
    expect(await Bun.file(secret).text()).toBe('root')
    await sandbox.close()
  })

  test('a file in a read root is readable through the sandbox user', async () => {
    const root = await directory(0o777)
    const readRoot = await directory(0o711)
    const grant = join(readRoot, 'grant.txt')
    await writeFile(grant, 'GRANT', { encoding: 'utf8', mode: 0o444 })
    await chmod(grant, 0o444)
    const sandbox = await unprivilegedOf({ workspaceRoot: root, readRoots: [readRoot] })
    const tools = fileTools({ sandbox })

    expect(String(await run(tools['read'], { path: grant }))).toContain('GRANT')
    await sandbox.close()
  })

  test('every file system method runs in the worker', async () => {
    const root = await directory(0o777)
    const sandbox = await unprivilegedOf({ workspaceRoot: root })
    const files = await sandbox.files()
    const nested = join(root, 'nested')

    await files.mkdir({ path: nested })
    await files.writeFile({ path: join(nested, 'one.txt'), content: 'one' })
    await files.writeFile({ path: join(root, 'bytes.bin'), content: new Uint8Array([1, 2, 3]) })
    expect((await files.stat({ path: join(nested, 'one.txt') })).isFile()).toBe(true)
    expect(await files.readFile({ path: join(nested, 'one.txt') })).toBe('one')
    expect([...(await files.readBytes({ path: join(root, 'bytes.bin') }))]).toEqual([1, 2, 3])
    expect(await files.readLink({ path: join(nested, 'one.txt') })).toBe(null)
    await symlink(join(nested, 'one.txt'), join(root, 'link.txt'))
    expect(await files.readLink({ path: join(root, 'link.txt') })).toBe(join(nested, 'one.txt'))
    expect((await files.readDirectory({ path: nested })).map((entry) => entry.name)).toContain(
      'one.txt',
    )
    expect(await files.glob({ pattern: '**/*.txt', cwd: root })).toContain(join(nested, 'one.txt'))
    await files.rename({ from: join(nested, 'one.txt'), to: join(nested, 'two.txt') })
    expect((await readdir(nested)).sort()).toEqual(['two.txt'])
    await files.removeFile({ path: join(nested, 'two.txt') })
    expect(await readdir(nested)).toEqual([])
    expect((await stat(join(root, 'bytes.bin'))).uid).toBe(65534)
    await sandbox.close()
  })
})
