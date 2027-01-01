import { describe, expect, it } from 'bun:test'

import { EFileContent, EScan, type LineRange, type LineRead } from '@dltech/atlas-core'
import { ECallStatus, type CallOp } from '@dltech/atlas-protocol'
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
const TEXT = 'alpha\nbravo\ncharlie\n'
const BINARY = '/work/a.bin'
const BINARY_BYTES = Uint8Array.from([1, 0, 2])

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

const rigOf = async () => {
  const ran: string[] = []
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
            if (registered.op === 'readLines') await held.gate?.opened
            return await registered.run(call)
          },
        })),
      }
    }

  const daemon = await createInMemoryDaemon({
    version: 'test',
    sandboxName: SANDBOX,
    secret: SECRET,
    groups: (given) => fakeDaemonGroups(given).map(watched),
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
  await plain.writeFile({ path: PATH, content: TEXT })
  await plain.writeFile({ path: BINARY, content: BINARY_BYTES })
  ran.length = 0

  const files = new DaemonAgentFileSystemPort({ calls })
  return {
    calls,
    daemon,
    ran,
    read: (path: string, range: LineRange = { firstLine: 1, limit: 10 }) =>
      runInCallScope({
        scopeKey: 'call-read',
        body: async () => {
          const bootId = calls.bootId()
          if (bootId !== undefined) markDispatched({ bootId })
          return await files.readLines({ path, ...range })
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

const linesOf = (read: LineRead): readonly string[] => {
  if (read.content.kind !== EFileContent.Text) throw new Error('not read as text')
  if (read.content.scan.kind !== EScan.Selected) throw new Error('nothing was selected')
  return read.content.scan.lines
}

describe('reading the lines of a file', () => {
  it('asks the pod once, for the lines only', async () => {
    const rig = await rigOf()

    const found = await rig.read(PATH, { firstLine: 2, limit: 1 })

    expect(found.stats.size).toBe(TEXT.length)
    expect(linesOf(found)).toEqual(['bravo'])
    expect(rig.ran).toEqual(['readLines'])
    await rig.stop()
  })

  it('brings back the head of a file that is not text', async () => {
    const rig = await rigOf()

    const { content } = await rig.read(BINARY)

    expect(content).toEqual({ kind: EFileContent.NotText, head: BINARY_BYTES })
    await rig.stop()
  })

  it('reports a directory by its stat and a missing path as missing', async () => {
    const rig = await rigOf()
    const directory = await rig.read('/work')
    expect(directory.content).toEqual({ kind: EFileContent.NotAFile })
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
    await until(() => rig.ran.includes('readLines'))

    rig.dropLink()
    await until(() => !rig.calls.linked())
    await rig.calls.ready()
    gate.open()

    expect(linesOf(await reading)).toEqual(['alpha', 'bravo', 'charlie'])
    expect(rig.ran.filter((op) => op === 'readLines')).toHaveLength(1)
    await rig.stop()
  }, 15_000)

  it('runs the read again after a daemon restart, instead of reporting it interrupted', async () => {
    const rig = await rigOf()
    const gate = rig.hold()
    const reading = rig.read(PATH)
    await until(() => rig.ran.includes('readLines'))

    const restarting = rig.daemon.restart()
    gate.open()
    await restarting

    expect(linesOf(await reading)).toEqual(['alpha', 'bravo', 'charlie'])
    expect(rig.ran.filter((op) => op === 'readLines')).toHaveLength(2)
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
