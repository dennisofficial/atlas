import { describe, expect, it } from 'bun:test'
import { POD_WAIT_INTERRUPTED, WorkspaceGate, type PrepareResult } from '@dltech/atlas-host'

import { gatedFilesOf, type GatedFiles } from '../gated-files'

const flushed = async (): Promise<void> => {
  for (let pass = 0; pass < 10; pass += 1) await Promise.resolve()
}

const filesOf = (reads: string[]): GatedFiles =>
  ({
    stat: async ({ path }: { path: string }) => {
      reads.push(`stat ${path}`)
      return { isFile: () => true, size: 3 }
    },
    readBytes: async ({ path }: { path: string }) => {
      reads.push(`read ${path}`)
      return new Uint8Array([1, 2, 3])
    },
    putFile: async ({ path }: { path: string }) => {
      reads.push(`put ${path}`)
      return { sha256: 'sha', size: 3 }
    },
  }) as unknown as GatedFiles

describe('files read for captures and message uploads', () => {
  it('reach the pod only after the workspace and every held check are ready', async () => {
    const gate = new WorkspaceGate()
    const wake = Promise.withResolvers<PrepareResult>()
    const placement = Promise.withResolvers<PrepareResult>()
    gate.arm(wake.promise)
    gate.require(placement.promise)
    const reads: string[] = []
    const files = gatedFilesOf({ files: filesOf(reads), gate })

    const reading = files.readBytes({ path: '/ctx/plan.png' })
    const putting = files.putFile({ path: '/ctx/plan.md', url: 'https://blob', size: 3 })
    wake.resolve({ ok: true })
    await flushed()
    expect(reads).toEqual([])

    placement.resolve({ ok: true })
    expect(await reading).toEqual(new Uint8Array([1, 2, 3]))
    expect(await putting).toEqual({ sha256: 'sha', size: 3 })
    expect(reads).toEqual(['read /ctx/plan.png', 'put /ctx/plan.md'])
  })

  it('refuse with the reason the workspace failed, without a pod call', async () => {
    const gate = new WorkspaceGate()
    gate.require(Promise.resolve({ ok: false, reason: 'the disk is full' }))
    const reads: string[] = []
    const files = gatedFilesOf({ files: filesOf(reads), gate })

    await expect(files.stat({ path: '/ctx/plan.md' })).rejects.toThrow(
      'the workspace failed to prepare: the disk is full',
    )
    await flushed()
    expect(reads).toEqual([])
  })

  it('stop waiting when the upload aborts', async () => {
    const gate = new WorkspaceGate()
    gate.arm(new Promise<PrepareResult>(() => {}))
    const controller = new AbortController()
    const files = gatedFilesOf({ files: filesOf([]), gate })

    const putting = files.putFile({
      path: '/ctx/plan.md',
      url: 'https://blob',
      size: 3,
      signal: controller.signal,
    })
    controller.abort()
    await expect(putting).rejects.toThrow(POD_WAIT_INTERRUPTED)
  })
})
