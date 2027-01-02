import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'bun:test'

import { ECallStatus, ECallFailure, type CallOp, type CallResult } from '@dltech/atlas-protocol'
import { invokeOp, type CallContext, type DaemonGroup } from '@dltech/atlas-protocol/engine'

import type { DaemonOpsDeps } from '../../ops/deps'
import { execGroup } from '../../ops/exec'
import { servicesGroup } from '../../ops/services'
import { connectKeeper, shutdownKeeper } from '../connect'
import { ECaptureKind } from '../protocol'

const ENTRY = join(import.meta.dir, '../../index.ts')
const CONFIRM_MS = 500
const RAN_AFTER_MS = 1_000

const homes: string[] = []
const stopped: number[] = []

afterEach(async () => {
  for (const pid of stopped.splice(0)) process.kill(pid, 'SIGCONT')
  for (const home of homes.splice(0)) {
    await shutdownKeeper(home)
    rmSync(home, { recursive: true, force: true })
  }
})

const rig = async () => {
  const home = mkdtempSync(join(tmpdir(), 'atlas-unconfirmed-'))
  homes.push(home)
  const { keeper } = await connectKeeper({ home, entry: ENTRY, env: process.env })
  const parent = await keeper.spawn({
    id: 'parent',
    cmd: ['/bin/sh', '-c', 'echo $PPID'],
    env: process.env,
    capture: { kind: ECaptureKind.File, path: join(home, 'ppid') },
    meta: null,
  })
  await parent.exit()
  const keeperPid = Number(await Bun.file(join(home, 'ppid')).text())
  keeper.release('parent')
  keeper.confirmMs = CONFIRM_MS
  const deps: DaemonOpsDeps = { env: process.env, home, keeper }
  const freeze = (): void => {
    stopped.push(keeperPid)
    process.kill(keeperPid, 'SIGSTOP')
  }
  const wake = async (): Promise<void> => {
    for (const pid of stopped.splice(0)) process.kill(pid, 'SIGCONT')
    await keeper.sync()
  }
  return { home, keeper, deps, freeze, wake, marker: join(home, 'marker') }
}

const contextFor = (args: { home: string; key: string; grew?: () => void }): CallContext => ({
  key: args.key,
  signal: new AbortController().signal,
  output: () => undefined,
  publish: () => undefined,
  durable: {
    outputFile: join(args.home, `${args.key}.out`),
    outputGrew: async () => {
      args.grew?.()
      return 0
    },
    afterPersist: () => undefined,
  },
})

const call = (args: {
  group: DaemonGroup
  home: string
  key: string
  op: CallOp
  grew?: () => void
}) => {
  const handler = args.group.ops.find((op) => op.op === args.op.op)
  if (handler === undefined) throw new Error(`no ${args.op.op}`)
  return invokeOp({ handler, op: args.op, ctx: contextFor(args) })
}

const expectUnknownEffects = (result: CallResult): void => {
  expect(result.status).toBe(ECallStatus.Failed)
  if (result.status !== ECallStatus.Failed) return
  expect(result.error.code).toBe(ECallFailure.Interrupted)
  expect(result.error.message).toContain('effects are unknown')
}

const slowMarkerScript = (marker: string): string =>
  `sleep ${RAN_AFTER_MS / 1000}; echo ran > ${marker}`

const slowMarker = (marker: string): string[] => ['/bin/sh', '-c', slowMarkerScript(marker)]

const execOn = (deps: DaemonOpsDeps): DaemonGroup => execGroup(deps)({ publish: () => undefined })

describe('a keeper that does not confirm a start', () => {
  it('answers unknown effects and stops the command once it wakes', async () => {
    const { home, keeper, deps, freeze, wake, marker } = await rig()
    freeze()

    const result = await call({
      group: execOn(deps),
      home,
      key: 'late',
      op: { op: 'exec', argv: slowMarker(marker) },
    })

    expectUnknownEffects(result)
    expect(keeper.find('exec:late')).toBeUndefined()
    await wake()
    await Bun.sleep(RAN_AFTER_MS + 300)
    expect(existsSync(marker)).toBe(false)
  }, 20_000)

  it('does not let the stopped command end a later one of the same name', async () => {
    const { home, keeper, freeze, wake } = await rig()
    const named = (cmd: string[]) => ({
      id: 'same',
      cmd,
      env: process.env,
      capture: { kind: ECaptureKind.File as const, path: join(home, 'same.out') },
      meta: null,
    })
    freeze()
    await expect(keeper.spawn(named(['sleep', '30']))).rejects.toThrow('did not answer')

    keeper.confirmMs = 10_000
    const again = keeper.spawn(named(['sleep', '30']))
    await wake()
    const kept = await again
    await Bun.sleep(300)
    await keeper.sync()

    expect(kept.running).toBe(true)
  }, 20_000)

  it('does not say that a service failed to start', async () => {
    const { home, deps, freeze, marker } = await rig()
    freeze()

    const result = await call({
      group: servicesGroup(deps)({ publish: () => undefined }),
      home,
      key: 'service',
      op: { op: 'services.start', serviceId: 'web', command: `echo ran > ${marker}`, cwd: home },
    })

    expectUnknownEffects(result)
  }, 20_000)
})

describe('a keeper that does not confirm a move to the background', () => {
  for (const cause of ['a claim', 'its deadline']) {
    it(`answers unknown effects and stops the command after ${cause}`, async () => {
      const { home, deps, freeze, wake, marker } = await rig()
      const group = execOn(deps)
      const byDeadline = cause === 'its deadline'
      let started: () => void = () => undefined
      const printed = new Promise<void>((resolve) => {
        started = resolve
      })
      const running = call({
        group,
        home,
        key: 'moving',
        grew: () => started(),
        op: {
          op: 'exec',
          argv: ['/bin/sh', '-c', `echo up; ${slowMarkerScript(marker)}`],
          ...(byDeadline ? { deadlineMs: 400, shellId: 'shell-1' } : {}),
        },
      })
      await printed
      freeze()
      const claim = byDeadline
        ? null
        : call({
            group,
            home,
            key: 'claim',
            op: { op: 'exec.background', execKey: 'moving', shellId: 'shell-1' },
          })

      expectUnknownEffects(await running)
      if (claim !== null) {
        expect(await claim).toMatchObject({ value: { adopted: false } })
      }
      await wake()
      await Bun.sleep(RAN_AFTER_MS + 300)
      expect(existsSync(marker)).toBe(false)
    }, 20_000)
  }
})
