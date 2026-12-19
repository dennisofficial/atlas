import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'

import { UidFileSystemPort } from '../sandbox/ports/uid-files'

let root = ''

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'sdk-uid-dispose-'))
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

const isAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

const exitOf = async (pid: number): Promise<boolean> => {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (!isAlive(pid)) return true
    await Bun.sleep(20)
  }
  return false
}

describe('closing the uid file port', () => {
  it('ends the worker process', async () => {
    const pidFile = join(root, 'worker.pid')
    const files = new UidFileSystemPort({
      root,
      prefix: (cmd) => ({
        file: '/bin/sh',
        argv: ['-c', `echo $$ > ${pidFile}; exec "$@"`, 'sh', ...cmd],
      }),
    })
    await files.writeFile({ path: join(root, 'note.txt'), content: 'hello' })
    const pid = Number((await readFile(pidFile, 'utf8')).trim())
    expect(isAlive(pid)).toBe(true)

    files.dispose()

    expect(await exitOf(pid)).toBe(true)
  })
})
