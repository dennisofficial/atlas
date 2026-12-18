import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'bun:test'

import { CallInterruptedError, toThreadId, type AgentFileSystemPort } from '@dltech/atlas-core'

import { EditTool } from '../edit'
import { ReadTool } from '../read'
import { SerializedWrites } from '../write-guard'
import { files } from './support'

const interruptedFiles = (): AgentFileSystemPort =>
  Object.assign(Object.create(files), {
    stat: () => Promise.reject(new CallInterruptedError({ message: 'stat was interrupted' })),
  })

const interruptedReadFiles = (): AgentFileSystemPort =>
  Object.assign(Object.create(files), {
    readFile: () =>
      Promise.reject(new CallInterruptedError({ message: 'readFile was interrupted' })),
  })

describe('tools that tolerate a missing file', () => {
  it('still surface an interrupted call instead of reporting the file as missing', async () => {
    const read = new ReadTool({ files: interruptedFiles() }).invoke({
      input: { path: '/workspace/a.txt' },
      signal: new AbortController().signal,
      idempotencyKey: 'interrupted-read',
      projectDirectory: '/workspace',
      threadId: toThreadId('thread-1'),
    })

    await expect(read).rejects.toBeInstanceOf(CallInterruptedError)
  })

  it('still surface an interrupted file read instead of reporting the file as absent', async () => {
    const root = await mkdtemp(join(tmpdir(), 'atlas-interrupted-read-'))
    const path = join(root, 'a.txt')
    await writeFile(path, 'here\n')

    const edit = new EditTool(new SerializedWrites(), interruptedReadFiles()).invoke({
      input: { path, oldString: 'here', newString: 'gone' },
      signal: new AbortController().signal,
      idempotencyKey: 'interrupted-edit',
      projectDirectory: root,
      threadId: toThreadId('thread-1'),
    })

    await expect(edit).rejects.toBeInstanceOf(CallInterruptedError)
  })

  it('still surface an interrupted create when the file is there to be read', async () => {
    const root = await mkdtemp(join(tmpdir(), 'atlas-interrupted-create-'))
    const path = join(root, 'a.txt')
    await writeFile(path, '')

    const edit = new EditTool(new SerializedWrites(), interruptedReadFiles()).invoke({
      input: { path, oldString: '', newString: 'filled\n' },
      signal: new AbortController().signal,
      idempotencyKey: 'interrupted-create',
      projectDirectory: root,
      threadId: toThreadId('thread-1'),
    })

    await expect(edit).rejects.toBeInstanceOf(CallInterruptedError)
  })
})
