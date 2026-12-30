import { describe, expect, it } from 'bun:test'

import { toThreadId, type ToolOutcome } from '@dltech/atlas-core'
import {
  DaemonAgentFileSystemPort,
  RemoteCalls,
  markDispatched,
  runInCallScope,
  systemTimers,
  type DaemonConnector,
} from '@dltech/atlas-host'
import {
  createInMemoryDaemon,
  inMemoryDaemonToken,
  type InMemoryDaemon,
} from '@dltech/atlas-protocol/testing'
import { EditTool } from '@dltech/atlas-tools/edit'
import { SerializedWrites } from '@dltech/atlas-tools/write-guard'

const SANDBOX = 'atlas-v2-edit-replay'
const SECRET = 'edit-replay-secret'
const PATH = '/work/a.txt'

const holderOf = async (args: { daemon: InMemoryDaemon; epoch: number }) => {
  const calls = new RemoteCalls({
    sessionId: 's-edit-replay',
    token: inMemoryDaemonToken({ secret: SECRET, sandboxName: SANDBOX }),
    connector: () =>
      Promise.resolve<DaemonConnector>((handlers) =>
        Promise.resolve(args.daemon.connectRaw(handlers)),
      ),
    timers: systemTimers,
    onFenced: () => {},
  })
  calls.open({ epoch: args.epoch })
  await calls.ready()
  const files = new DaemonAgentFileSystemPort({ calls })
  return {
    calls,
    files,
    edit: (bootId: string): Promise<ToolOutcome> =>
      runInCallScope({
        scopeKey: 'call-edit',
        body: async () => {
          markDispatched({ bootId })
          return await new EditTool(new SerializedWrites(), files).invoke({
            input: { path: PATH, oldString: 'before', newString: 'after' },
            signal: new AbortController().signal,
            idempotencyKey: 'call-edit',
            projectDirectory: '/work',
            threadId: toThreadId('thread-1'),
          })
        },
      }),
  }
}

describe('an edit whose result was never recorded', () => {
  it('replays as the success it was after both the host and the daemon went away', async () => {
    const daemon = await createInMemoryDaemon({
      version: 'test',
      sandboxName: SANDBOX,
      secret: SECRET,
    })
    const bootId = daemon.bootId()
    const first = await holderOf({ daemon, epoch: 1 })
    await first.files.mkdir({ path: '/work' })
    await first.files.writeFile({ path: PATH, content: 'before\n' })
    const applied = await first.edit(bootId)
    expect(applied.ok).toBe(true)

    first.calls.close()
    await daemon.restart()
    const second = await holderOf({ daemon, epoch: 2 })

    expect(await second.edit(bootId)).toEqual(applied)
    expect(await second.files.readFile({ path: PATH })).toBe('after\n')

    second.calls.close()
    await daemon.stop()
  })
})
