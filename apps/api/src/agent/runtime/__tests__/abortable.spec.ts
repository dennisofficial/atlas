import { describe, expect, it } from 'bun:test'
import { join } from 'node:path'

import { abortable } from '../abortable'

const ABORTED_SOURCE = join(import.meta.dir, 'fixtures', 'abortable-rejected.ts')

describe('aborting a runtime wait', () => {
  it('observes the source rejection even when the signal was already aborted', async () => {
    const child = Bun.spawn([process.execPath, ABORTED_SOURCE], { stdout: 'pipe', stderr: 'pipe' })
    const output = await new Response(child.stderr).text()
    expect(await child.exited).toBe(0)
    expect(output).not.toContain('error:')
  })

  it('rejects with the abort reason before the source settles', async () => {
    const reason = new Error('the holder drained')
    await expect(abortable(new Promise(() => undefined), AbortSignal.abort(reason))).rejects.toBe(
      reason,
    )
  })

  it('still propagates an awaited source failure', async () => {
    const failure = new Error('the daemon refused the hello')
    await expect(abortable(Promise.reject(failure), new AbortController().signal)).rejects.toBe(
      failure,
    )
  })

  it('returns the source value while the signal is live', async () => {
    expect(await abortable(Promise.resolve('ready'), new AbortController().signal)).toBe('ready')
  })
})
