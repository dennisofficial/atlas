import { describe, expect, it } from 'bun:test'

import { ECallStatus, EDaemonCapability, type CallOp } from '@dltech/atlas-protocol'
import type { DaemonGroupFactory } from '@dltech/atlas-protocol/engine'
import {
  createInMemoryDaemon,
  fakeDaemonGroups,
  inMemoryDaemonToken,
} from '@dltech/atlas-protocol/testing'

import {
  DaemonAgentFileSystemPort,
  DaemonFileSystemPort,
  RemoteCalls,
  markDispatched,
  runInCallScope,
  systemTimers,
  type DaemonConnector,
} from '../..'

const SANDBOX = 'atlas-v2-read-with-stat'
const SECRET = 'read-with-stat-secret'
const PATH = '/work/a.txt'

type Gate = { opened: Promise<void>; open(): void }

const gateOf = (): Gate => {
  let open = (): void => {}
  const opened = new Promise<void>((resolve) => {
    open = resolve
  })
  return { opened, open: () => open() }
}

const until = async (check: () => boolean): Promise<void> => {
  for (let attempt = 0; attempt < 400; attempt += 1) {
    if (check()) return
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  throw new Error('timed out')
}

const rigOf = async (args: { capabilities?: readonly string[] | undefined } = {}) => {
  const ran: string[] = []
  const running = { now: 0, most: 0 }
  const held: { gate: Gate | undefined } = { gate: undefined }

  const watched =
    (factory: DaemonGroupFactory): DaemonGroupFactory =>
    (context) => {
      const group = factory(context)
      return {
        ...group,
        ops: group.ops.map((registered) => ({
          ...registered,
          run: async (call: Parameters<typeof registered.run>[0]) => {
            ran.push(registered.op)
            running.now += 1
            running.most = Math.max(running.most, running.now)
            try {
              await new Promise((resolve) => setTimeout(resolve, 5))
              if (registered.op === 'readBytes') await held.gate?.opened
              return await registered.run(call)
            } finally {
              running.now -= 1
            }
          },
        })),
      }
    }

  const daemon = await createInMemoryDaemon({
    version: 'test',
    sandboxName: SANDBOX,
    secret: SECRET,
    groups: (given) => fakeDaemonGroups(given).map(watched),
    capabilities: args.capabilities ?? [EDaemonCapability.ReadBytesRegularOnly],
  })
  const sockets: { close(): void }[] = []
  const connector = (): Promise<DaemonConnector> =>
    Promise.resolve((handlers) => {
      const socket = daemon.connectRaw(handlers)
      sockets.push(socket)
      return Promise.resolve(socket)
    })
  const calls = new RemoteCalls({
    sessionId: 's-read-with-stat',
    token: inMemoryDaemonToken({ secret: SECRET, sandboxName: SANDBOX }),
    connector,
    timers: systemTimers,
    onFenced: () => {},
  })
  calls.open({ epoch: 1 })
  await calls.ready()
  const plain = new DaemonFileSystemPort({ calls })
  await plain.mkdir({ path: '/work' })
  await plain.writeFile({ path: PATH, content: 'alpha' })
  ran.length = 0
  running.most = 0

  const files = new DaemonAgentFileSystemPort({ calls })
  return {
    calls,
    daemon,
    ran,
    running,
    read: (path: string, length = 1024) =>
      runInCallScope({
        scopeKey: 'call-read',
        body: async () => {
          const bootId = calls.bootId()
          if (bootId !== undefined) markDispatched({ bootId })
          return await files.readWithStat({ path, length })
        },
      }),
    hold: (): Gate => {
      held.gate = gateOf()
      return held.gate
    },
    dropLink: () => sockets.at(-1)?.close(),
    stop: async () => {
      held.gate?.open()
      calls.close()
      await daemon.stop()
    },
  }
}

const textOf = (bytes: Uint8Array | null): string | null =>
  bytes === null ? null : new TextDecoder().decode(bytes)

describe('reading a file with its stat', () => {
  it('asks for both at once when the daemon refuses special files', async () => {
    const rig = await rigOf()

    const found = await rig.read(PATH)

    expect(found.stats.size).toBe(5)
    expect(textOf(found.bytes)).toBe('alpha')
    expect(rig.ran.toSorted()).toEqual(['readBytes', 'stat'])
    expect(rig.running.most).toBe(2)
    await rig.stop()
  })

  it('asks an older daemon for the stat first, and never reads a directory from it', async () => {
    const rig = await rigOf({ capabilities: [] })

    expect(textOf((await rig.read(PATH)).bytes)).toBe('alpha')
    expect(rig.ran).toEqual(['stat', 'readBytes'])
    expect(rig.running.most).toBe(1)

    rig.ran.length = 0
    rig.calls.close()
    await rig.stop()

    const directory = await rigOf({ capabilities: [] })
    expect((await directory.read('/work')).bytes).toBeNull()
    expect(directory.ran).toEqual(['stat'])
    await directory.stop()
  })

  it('brings back no more bytes than it was asked for', async () => {
    const rig = await rigOf()

    const found = await rig.read(PATH, 3)

    expect(found.stats.size).toBe(5)
    expect(textOf(found.bytes)).toBe('alp')
    await rig.stop()
  })

  it('reports a directory by its stat and a missing path as missing', async () => {
    const rig = await rigOf()

    const directory = await rig.read('/work')
    expect(directory.bytes).toBeNull()
    expect(directory.stats.isDirectory()).toBe(true)
    await rig.stop()

    const missing = await rigOf()
    await expect(missing.read('/work/none.txt')).rejects.toMatchObject({ code: 'ENOENT' })
    await missing.stop()
  })
})

describe('a read the pod link loses halfway', () => {
  it('collects the running read after a reconnect, without running it twice', async () => {
    const rig = await rigOf()
    const gate = rig.hold()
    const reading = rig.read(PATH)
    await until(() => rig.ran.includes('readBytes'))

    rig.dropLink()
    await until(() => !rig.calls.linked())
    await rig.calls.ready()
    gate.open()

    expect(textOf((await reading).bytes)).toBe('alpha')
    expect(rig.ran.filter((op) => op === 'readBytes')).toHaveLength(1)
    await rig.stop()
  }, 15_000)

  it('runs the read again after a daemon restart, instead of reporting it interrupted', async () => {
    const rig = await rigOf()
    const gate = rig.hold()
    const reading = rig.read(PATH)
    await until(() => rig.ran.includes('readBytes'))

    const restarting = rig.daemon.restart()
    gate.open()
    await restarting

    expect(textOf((await reading).bytes)).toBe('alpha')
    expect(rig.ran.filter((op) => op === 'readBytes')).toHaveLength(2)
    await rig.stop()
  }, 15_000)

  it('reruns a digest on another boot as well', async () => {
    const rig = await rigOf()
    const op: CallOp = { op: 'digestFile', path: PATH }

    const result = await rig.calls.invoke({
      key: 'replayed-digest',
      op,
      replayed: true,
      dispatchedBootId: 'boot-before',
    })

    expect(result.status).toBe(ECallStatus.Ok)
    await rig.stop()
  })
})
