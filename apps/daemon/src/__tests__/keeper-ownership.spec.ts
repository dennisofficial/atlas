import { afterEach, describe, expect, it } from 'bun:test'
import { rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { connectWebSocket, daemonTestToken } from '../testing'
import { startRig, type Rig } from './keeper-rig'

const rigs: Rig[] = []

afterEach(async () => {
  for (const rig of rigs.splice(0)) await rig.close()
})

const boot = async (): Promise<Rig> => {
  const rig = await startRig()
  rigs.push(rig)
  return rig
}

const hello = async (port: number, epoch: number): Promise<string> => {
  const session = await connectWebSocket(port)
  session.send({ kind: 'hello', sessionId: 'keeper', epoch, token: daemonTestToken() })
  const answer = await session.until(
    (frame) => frame.kind === 'hello-reply' || frame.kind === 'error',
    { label: 'the answer to hello' },
  )
  session.close()
  return answer.kind === 'error' ? answer.errorKind : answer.kind
}

describe('the accepted epoch of a replaced daemon', () => {
  it('still refuses an older host', async () => {
    const rig = await boot()
    expect(await hello(rig.daemon().port, 9)).toBe('hello-reply')

    const port = await rig.crashUnattended()

    expect(await hello(port, 8)).toBe('stale-epoch')
    expect(await hello(port, 9)).toBe('hello-reply')
  }, 60_000)

  it('does not depend on a write to the daemon home', async () => {
    const rig = await boot()
    const carry = join(rig.home, 'daemon', 'carry')
    rmSync(carry, { recursive: true, force: true })
    writeFileSync(carry, 'no directory can be made here')
    expect(await hello(rig.daemon().port, 9)).toBe('hello-reply')

    const port = await rig.crashUnattended()

    expect(await hello(port, 8)).toBe('stale-epoch')
  }, 60_000)
})
