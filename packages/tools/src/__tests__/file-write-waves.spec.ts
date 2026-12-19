import { lstat, mkdtemp, readFile, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { toThreadId, type ToolOutcome } from '@dltech/atlas-core'
import { beforeEach, describe, expect, it } from 'bun:test'

import { EditTool } from '../edit'
import { MultiEditTool } from '../multi-edit'
import { WriteTool } from '../write'
import { SerializedWrites } from '../write-guard'
import { RecordingFileSystemPort } from './support-filesystem'

let root = ''
let files: RecordingFileSystemPort

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'atlas-write-waves-'))
  files = new RecordingFileSystemPort()
})

const threadId = toThreadId('thread-waves')

const invoke = (args: {
  tool: EditTool | MultiEditTool | WriteTool
  input: unknown
}): Promise<ToolOutcome> =>
  args.tool.invoke({
    input: args.input,
    signal: new AbortController().signal,
    idempotencyKey: 'waves',
    projectDirectory: root,
    threadId,
  })

const edit = (input: unknown): Promise<ToolOutcome> =>
  invoke({ tool: new EditTool(new SerializedWrites(), files), input })

const multiEdit = (input: unknown): Promise<ToolOutcome> =>
  invoke({ tool: new MultiEditTool(new SerializedWrites(), files), input })

const write = (input: unknown): Promise<ToolOutcome> =>
  invoke({ tool: new WriteTool(new SerializedWrites(), files), input })

const fileHolding = async (args: { name: string; text: string }): Promise<string> => {
  const path = join(root, args.name)
  await writeFile(path, args.text)
  return path
}

const expectOk = (outcome: ToolOutcome): void => {
  if (!outcome.ok) throw new Error(outcome.reason)
}

describe('a write tool issues as few sequential pod calls as it can', () => {
  it('edits an existing file without making its parent directory and in at most four waves', async () => {
    const path = await fileHolding({ name: 'plain.ts', text: 'const a = 1\n' })
    files.calls.length = 0
    files.waves.length = 0

    expectOk(await edit({ path, oldString: '1', newString: '2' }))

    expect(await readFile(path, 'utf8')).toBe('const a = 2\n')
    expect(files.names()).not.toContain('mkdir')
    expect(files.waves.length).toBeLessThanOrEqual(4)
  })

  it('creates a file that does not exist yet by making its parent directory first', async () => {
    const path = join(root, 'nested', 'deep', 'new.ts')
    files.calls.length = 0
    files.waves.length = 0

    expectOk(await edit({ path, oldString: '', newString: 'x\n' }))

    expect(await readFile(path, 'utf8')).toBe('x\n')
    expect(files.names()).toContain('mkdir')
    expect(files.waves.length).toBeLessThanOrEqual(4)
  })

  it('refills an existing empty file without making its parent directory', async () => {
    const path = await fileHolding({ name: 'empty.ts', text: '' })
    files.calls.length = 0
    files.waves.length = 0

    expectOk(await edit({ path, oldString: '', newString: 'filled\n' }))

    expect(await readFile(path, 'utf8')).toBe('filled\n')
    expect(files.names()).not.toContain('mkdir')
    expect(files.waves.length).toBeLessThanOrEqual(4)
  })

  it('applies several edits to an existing file in at most three waves without mkdir', async () => {
    const path = await fileHolding({ name: 'multi.ts', text: 'a\nb\n' })
    files.calls.length = 0
    files.waves.length = 0

    expectOk(
      await multiEdit({
        path,
        edits: [
          { oldString: 'a', newString: 'one' },
          { oldString: 'b', newString: 'two' },
        ],
      }),
    )

    expect(await readFile(path, 'utf8')).toBe('one\ntwo\n')
    expect(files.names()).not.toContain('mkdir')
    expect(files.waves.length).toBeLessThanOrEqual(3)
  })

  it('overwrites an existing file in at most three waves without mkdir', async () => {
    const path = await fileHolding({ name: 'over.ts', text: 'old\n' })
    files.calls.length = 0
    files.waves.length = 0

    expectOk(await write({ path, content: 'new\n' }))

    expect(await readFile(path, 'utf8')).toBe('new\n')
    expect(files.names()).not.toContain('mkdir')
    expect(files.waves.length).toBeLessThanOrEqual(3)
  })

  it('creates a new file by making its parent directory and in at most four waves', async () => {
    const path = join(root, 'fresh', 'new.ts')
    files.calls.length = 0
    files.waves.length = 0

    expectOk(await write({ path, content: 'x\n' }))

    expect(await readFile(path, 'utf8')).toBe('x\n')
    expect(files.names()).toContain('mkdir')
    expect(files.waves.length).toBeLessThanOrEqual(4)
  })

  it('edits through a symlink to its target without making the target directory', async () => {
    const target = await fileHolding({ name: 'real.txt', text: 'old\n' })
    const link = join(root, 'link.txt')
    await symlink(target, link)
    files.calls.length = 0
    files.waves.length = 0

    expectOk(await edit({ path: link, oldString: 'old', newString: 'new' }))

    expect((await lstat(link)).isSymbolicLink()).toBe(true)
    expect(await readFile(target, 'utf8')).toBe('new\n')
    expect(files.names()).not.toContain('mkdir')
    expect(files.waves.length).toBeLessThanOrEqual(4)
  })

  it('writes through a symlink to its target in at most four waves without mkdir', async () => {
    const target = await fileHolding({ name: 'real-write.txt', text: 'old\n' })
    const link = join(root, 'link-write.txt')
    await symlink(target, link)
    files.calls.length = 0
    files.waves.length = 0

    expectOk(await write({ path: link, content: 'new\n' }))

    expect((await lstat(link)).isSymbolicLink()).toBe(true)
    expect(await readFile(target, 'utf8')).toBe('new\n')
    expect(files.names()).not.toContain('mkdir')
    expect(files.waves.length).toBeLessThanOrEqual(4)
  })

  it('refuses a directory path in each tool without writing anything', async () => {
    const outcomeEdit = await edit({ path: root, oldString: 'a', newString: 'b' })
    const outcomeMulti = await multiEdit({
      path: root,
      edits: [{ oldString: 'a', newString: 'b' }],
    })
    const outcomeWrite = await write({ path: root, content: 'x\n' })

    expect(outcomeEdit).toEqual({ ok: false, reason: `${root} is not a regular file.` })
    expect(outcomeMulti).toEqual({ ok: false, reason: `${root} is not a regular file.` })
    expect(outcomeWrite).toEqual({
      ok: false,
      reason: `${root} already exists and is not a regular file.`,
    })
    expect(files.names()).not.toContain('writeFile')
    expect(files.names()).not.toContain('rename')
  })

  it('reports a missing file to an edit that needs one to exist', async () => {
    const path = join(root, 'absent.ts')

    const outcome = await edit({ path, oldString: 'a', newString: 'b' })

    expect(outcome).toEqual({ ok: false, reason: `File does not exist: ${path}` })
    expect(files.names()).not.toContain('mkdir')
  })
})
