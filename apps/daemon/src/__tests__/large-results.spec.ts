import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterAll, beforeAll, expect, it } from 'bun:test'

import { ECallStatus } from '@dltech/atlas-protocol'

import { oomTarget, openSession } from './oom-rig'

const FILE_BYTES = 20 * 1024 * 1024

let root = ''
let path = ''

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'large-results-'))
  path = join(root, 'large.log')
  await writeFile(path, Buffer.alloc(FILE_BYTES, 'a line of a large log\n'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

it('delivers several results past the socket buffer limit on one connection', async () => {
  const handle = await oomTarget.start()
  const keys = ['large-1', 'large-2', 'large-3']
  try {
    const session = await openSession(handle)
    for (const key of keys) {
      session.send({ kind: 'run', key, epoch: 1, op: { op: 'readBytes', path } })
    }
    for (let sent = 0; sent < 20; sent += 1) session.send({ kind: 'ping' })

    for (const key of keys) {
      const frame = await session.until((seen) => seen.kind === 'result' && seen.key === key)
      if (frame.kind !== 'result' || frame.result.status !== ECallStatus.Ok) {
        throw new Error(`${key} did not come back`)
      }
      expect(Buffer.from(String(frame.result.value), 'base64')).toHaveLength(FILE_BYTES)
    }
    session.send({ kind: 'run', key: 'after', epoch: 1, op: { op: 'stat', path } })
    const after = await session.until((seen) => seen.kind === 'result' && seen.key === 'after')
    expect(after.kind === 'result' && after.result.status).toBe(ECallStatus.Ok)
  } finally {
    await handle.stop()
  }
}, 60_000)
