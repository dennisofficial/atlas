import { describe, expect, it } from 'bun:test'
import { FakeMediaStore } from '@dltech/atlas-media/testing'
import {
  ECallFailure,
  ECallStatus,
  EFilesRoot,
  type CallOp,
  type CallResult,
} from '@dltech/atlas-protocol'

import { asUser, CHECKOUT_ROOT, opsOf, setupFiles, stageCheckout } from './files.service.fixture'

const statOf = (args: { size: number; isFile?: boolean }): CallResult => ({
  status: ECallStatus.Ok,
  op: 'stat',
  value: {
    size: args.size,
    mode: 0,
    mtimeMs: 0,
    isFile: args.isFile ?? true,
    isDirectory: args.isFile === false,
  },
})

const putOf = (size: number): CallResult => ({
  status: ECallStatus.Ok,
  op: 'putFile',
  value: { sha256: 'ab'.repeat(32), size },
})

const failed = (op: 'stat' | 'putFile'): CallResult => ({
  status: ECallStatus.Failed,
  op,
  error: { code: ECallFailure.NotFound, message: 'no such file' },
})

describe('FilesService.download', () => {
  it('has the pod store the file and answers a link that saves it', async () => {
    const seen: CallOp[] = []
    const { files, sessions, plane } = setupFiles(opsOf([statOf({ size: 7 }), putOf(7)], seen))
    const sessionId = await asUser(sessions)
    await stageCheckout({
      plane,
      sessionId,
      checkoutId: 'co-1',
      worktreePath: CHECKOUT_ROOT,
      updatedAt: 1,
      paths: ['dist/app.dmg'],
    })

    const output = await files.download({
      userId: 'user-a',
      sessionId,
      checkoutId: 'co-1',
      path: 'dist/app.dmg',
    })

    expect(output).toMatchObject({ name: 'app.dmg', size: 7 })
    expect(output.downloadUrl).toMatch(/\/user-a\/[0-9a-f-]{36}\/app\.dmg\?.*download=1$/)
    expect(seen).toEqual([
      { op: 'stat', path: `${CHECKOUT_ROOT}/dist/app.dmg` },
      {
        op: 'putFile',
        path: `${CHECKOUT_ROOT}/dist/app.dmg`,
        url: expect.stringContaining('/app.dmg'),
        size: 7,
      },
    ])
  })

  it('refuses a folder and a file over the limit before it uploads', async () => {
    const seen: CallOp[] = []
    const { files, sessions } = setupFiles(
      opsOf([statOf({ size: 0, isFile: false }), statOf({ size: 100 * 1024 * 1024 + 1 })], seen),
    )
    const sessionId = await asUser(sessions)
    const download = () => files.download({ userId: 'user-a', sessionId, path: 'dist' })

    await expect(download()).rejects.toThrow('not a file')
    await expect(download()).rejects.toThrow('this file is over the 100 MB download limit')
    expect(seen.map((op) => op.op)).toEqual(['stat', 'stat'])
  })

  it('passes on why the pod could not read or store the file', async () => {
    const { files, sessions } = setupFiles(
      opsOf([failed('stat'), statOf({ size: 7 }), failed('putFile')]),
    )
    const sessionId = await asUser(sessions)
    const download = () => files.download({ userId: 'user-a', sessionId, path: 'a.zip' })

    await expect(download()).rejects.toThrow('no such file')
    await expect(download()).rejects.toThrow('no such file')
  })

  it('answers the link when the file arrived but the pod call lost its answer', async () => {
    const store = new FakeMediaStore()
    const ops = opsOf([statOf({ size: 7 })])
    const { files, sessions } = setupFiles(
      {
        ...ops,
        invoke: async (args) => {
          if (args.op.op !== 'putFile') return ops.invoke(args)
          const pathname = new URL(args.op.url).pathname.replace('/put/', '')
          await store.put({ pathname, bytes: new Uint8Array(7) })
          throw new Error('blob already exists')
        },
      },
      store,
    )
    const sessionId = await asUser(sessions)

    const output = await files.download({ userId: 'user-a', sessionId, path: 'a.zip' })

    expect(output).toMatchObject({ name: 'a.zip', size: 7 })
  })

  it('refuses a path outside the root and a session of another user', async () => {
    const seen: CallOp[] = []
    const { files, sessions } = setupFiles(opsOf([], seen))
    const sessionId = await asUser(sessions)

    await expect(
      files.download({
        userId: 'user-a',
        sessionId,
        path: '../../etc/passwd',
        root: EFilesRoot.Context,
      }),
    ).rejects.toThrow()
    await expect(files.download({ userId: 'user-b', sessionId, path: 'a.zip' })).rejects.toThrow()
    expect(seen).toEqual([])
  })
})

describe('FilesService.read of a binary file', () => {
  it('says there is no preview instead of showing its bytes as text', async () => {
    const { files, sessions } = setupFiles(
      opsOf([
        statOf({ size: 4 }),
        { status: ECallStatus.Ok, op: 'readFile', value: 'PK\u0003\u0000' },
      ]),
    )
    const sessionId = await asUser(sessions)
    expect(await files.read({ userId: 'user-a', sessionId, path: 'app.zip' })).toEqual({
      file: { type: 'refused', path: 'app.zip', reason: 'no preview for this file' },
    })
  })
})
