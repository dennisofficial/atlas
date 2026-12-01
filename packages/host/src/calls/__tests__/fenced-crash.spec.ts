import { describe, expect, it } from 'bun:test'
import { join } from 'node:path'

import { FencedError } from '../errors'
import { startFakePod, until } from './fake-pod'

const ABANDONED_INVOKE = join(import.meta.dir, 'fixtures', 'abandoned-invoke.ts')

describe('a fenced call that nobody awaits', () => {
  it('keeps the process up when a pending invocation is abandoned and the link closes', async () => {
    const child = Bun.spawn([process.execPath, ABANDONED_INVOKE], {
      stdout: 'pipe',
      stderr: 'pipe',
    })
    const output = await new Response(child.stderr).text()
    const exitCode = await child.exited

    expect(output).not.toContain('FencedError')
    expect(exitCode).toBe(0)
  })

  it('still rejects the caller that awaits a pending call when the link closes', async () => {
    const pod = await startFakePod()
    const pending = pod.calls.invoke({ key: 'awaited', op: { op: 'stat', path: '/' } })
    await until(() => pod.daemon.running.has('awaited'))

    pod.calls.close()

    await expect(pending).rejects.toBeInstanceOf(FencedError)
  })
})
