import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'bun:test'

import { connectKeeper, shutdownKeeper, type ConnectedKeeper } from '../connect'
import { openKeeper } from '../open'
import { ECaptureKind, keeperPidPathOf } from '../protocol'

const ENTRY = join(import.meta.dir, '../../index.ts')
const DEADLINE_MS = 1_500

const homes: string[] = []
const stopped: number[] = []
const strays: number[] = []

afterEach(async () => {
  for (const pid of stopped.splice(0)) signal(pid, 'SIGCONT')
  for (const home of homes.splice(0)) {
    await shutdownKeeper(home)
    rmSync(home, { recursive: true, force: true })
  }
  for (const pid of strays.splice(0)) signal(pid, 'SIGKILL')
})

const signal = (pid: number, name: NodeJS.Signals): void => {
  try {
    process.kill(pid, name)
  } catch {}
}

const alive = (pid: number): boolean => {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8')
    return stat.slice(stat.lastIndexOf(')') + 2, stat.lastIndexOf(')') + 3) !== 'Z'
  } catch {
    return false
  }
}

const newHome = (): string => {
  const home = mkdtempSync(join(tmpdir(), 'atlas-deadline-'))
  homes.push(home)
  return home
}

const argsFor = (home: string) => ({
  home,
  entry: ENTRY,
  env: process.env,
  deadlineMs: DEADLINE_MS,
})

const workOn = async (connected: ConnectedKeeper) => {
  const kept = await connected.keeper.spawn({
    id: 'work',
    cmd: ['/bin/sh', '-c', 'echo $PPID; exec sleep 60'],
    env: process.env,
    capture: { kind: ECaptureKind.Stream, windowBytes: 1024, lossless: false },
    meta: null,
  })
  const keeperPid = await new Promise<number>((resolve) => {
    kept.onData(({ bytes }) => resolve(Number(Buffer.from(bytes).toString().trim())))
  })
  strays.push(kept.pid, keeperPid)
  return { pid: kept.pid, keeperPid }
}

const freeze = (pid: number): void => {
  stopped.push(pid)
  process.kill(pid, 'SIGSTOP')
}

describe('a keeper that lives but does not answer', () => {
  it('is killed with its work before another one starts', async () => {
    const home = newHome()
    const first = await connectKeeper(argsFor(home))
    const work = await workOn(first)
    first.keeper.close()
    freeze(work.keeperPid)

    const next = await connectKeeper(argsFor(home))

    expect(next.adopted).toBe(false)
    expect(next.keeper.generation).not.toBe(first.keeper.generation)
    expect(next.keeper.all()).toEqual([])
    expect(alive(work.keeperPid)).toBe(false)
    expect(alive(work.pid)).toBe(false)
    next.keeper.close()
  }, 20_000)

  it('does not get an epoch counted as kept', async () => {
    const home = newHome()
    const { keeper } = await connectKeeper(argsFor(home))
    const work = await workOn({ keeper } as ConnectedKeeper)
    freeze(work.keeperPid)

    await expect(keeper.keepEpoch(3, { deadlineMs: 300 })).rejects.toThrow('did not answer')
    expect(keeper.epoch).toBe(0)

    signal(work.keeperPid, 'SIGCONT')
    await keeper.keepEpoch(3)
    expect(keeper.epoch).toBe(3)
    keeper.close()
  }, 20_000)

  it('is not replaced by local processes when it cannot be identified', async () => {
    const home = newHome()
    const first = await connectKeeper(argsFor(home))
    const work = await workOn(first)
    first.keeper.close()
    rmSync(keeperPidPathOf(home), { force: true })
    freeze(work.keeperPid)

    await expect(openKeeper(argsFor(home))).rejects.toThrow('did not answer')

    expect(alive(work.pid)).toBe(true)
  }, 20_000)

  it('does not hold up a sync or a shutdown', async () => {
    const connected = await connectKeeper(argsFor(newHome()))
    const work = await workOn(connected)
    freeze(work.keeperPid)

    await expect(connected.keeper.sync({ deadlineMs: 300 })).rejects.toThrow('did not answer')
    await expect(connected.keeper.shutdown({ deadlineMs: 300 })).rejects.toThrow('did not answer')
  }, 20_000)
})

describe('a daemon that cannot take a keeper', () => {
  it('does not run local processes while another daemon owns it', async () => {
    const home = newHome()
    const owner = await connectKeeper(argsFor(home))

    await expect(openKeeper(argsFor(home))).rejects.toThrow('another daemon')
    owner.keeper.close()
  }, 20_000)

  it('runs local processes when no keeper can start', async () => {
    const opened = await openKeeper({ ...argsFor(newHome()), entry: '/nonexistent/entry.js' })

    expect(opened.keeper.durable).toBe(false)
  }, 20_000)
})
