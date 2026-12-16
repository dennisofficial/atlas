import { expect, it } from 'bun:test'
import { EExecOutcome } from '@dltech/atlas-protocol'
import type { DaemonSession } from '@dltech/atlas-protocol/testing'

import { execResult, startExec } from './exec-background-rig'
import { oomTarget, openSession } from './oom-rig'

const key = 'noisy-foreground'
const outputOf = (session: DaemonSession): Buffer =>
  Buffer.concat(
    session
      .frames()
      .flatMap((frame) =>
        frame.kind === 'output' && frame.key === key ? [Buffer.from(frame.bytes, 'base64')] : [],
      ),
  )

it('bounds foreground output before delivery and replays the failure and final diagnostics', async () => {
  const handle = await oomTarget.start()
  const command =
    "printf 'started\\n'; yes diagnostics | head -c 4194304; printf '\\nfinal error\\n' >&2; exit 7"
  const args = { key, command, deadlineMs: 15_000, shellId: 'noisy-shell' }
  try {
    const session = await openSession(handle)
    await startExec({ session, ...args })
    const result = await execResult({ session, key })
    expect(result.outcome).toBe(EExecOutcome.Exited)
    expect(result.exitCode).toBe(7)
    expect(result.outputBytes).toBeLessThan(2 * 1024 * 1024)
    const output = outputOf(session)
    expect(output.length).toBe(result.outputBytes)
    expect(output.includes('started\n')).toBe(true)
    expect(output.includes('bytes omitted')).toBe(true)
    expect(output.includes('final error\n')).toBe(true)
    session.close()
    const replay = await openSession(handle)
    await startExec({ session: replay, ...args })
    expect(await execResult({ session: replay, key })).toEqual(result)
    expect(outputOf(replay).equals(output)).toBe(true)
  } finally {
    await handle.stop()
  }
}, 30_000)
