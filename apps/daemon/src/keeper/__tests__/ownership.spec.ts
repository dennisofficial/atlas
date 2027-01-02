import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'bun:test'

import { connectKeeper, shutdownKeeper, type ConnectedKeeper } from '../connect'
import { ECaptureKind, keeperSocketPathOf } from '../protocol'

const ENTRY = join(import.meta.dir, '../../index.ts')
const FIXTURE = join(import.meta.dir, 'serve.fixture.ts')

const homes: string[] = []
const children: Bun.Subprocess[] = []

afterEach(async () => {
  for (const home of homes.splice(0)) {
    await shutdownKeeper(home)
    rmSync(home, { recursive: true, force: true })
  }
  for (const child of children.splice(0)) child.kill('SIGKILL')
})

const newHome = (): string => {
  const home = mkdtempSync(join(tmpdir(), 'atlas-owner-'))
  homes.push(home)
  return home
}

const connect = (home: string, deadlineMs = 10_000): Promise<ConnectedKeeper> =>
  connectKeeper({ home, entry: ENTRY, env: process.env, deadlineMs })

const exitingWith = (connected: ConnectedKeeper, code: number) =>
  connected.keeper.spawn({
    id: `exit-${code}`,
    cmd: ['/bin/sh', '-c', `sleep 0.3; exit ${code}`],
    env: process.env,
    capture: { kind: ECaptureKind.File, path: join(homes[0] ?? tmpdir(), `out-${code}`) },
    meta: null,
  })

const serveIn = async (args: { home: string; count?: number }) => {
  const child = Bun.spawn({
    cmd: [process.execPath, FIXTURE, args.home, String(args.count ?? 1)],
    stdout: 'pipe',
    stderr: 'inherit',
  })
  children.push(child)
  const reader = child.stdout.getReader()
  let seen = ''
  while (!seen.includes('\n')) {
    const { done, value } = await reader.read()
    if (done) break
    seen += Buffer.from(value).toString()
  }
  reader.releaseLock()
  return { child, served: JSON.parse(seen) as boolean[] }
}

describe('one keeper for one home', () => {
  it('starts only once when two start at the same time', async () => {
    const { served } = await serveIn({ home: newHome(), count: 2 })

    expect(served.toSorted()).toEqual([false, true])
  })

  it('can be started again after it was killed', async () => {
    const home = newHome()
    const first = await serveIn({ home })
    expect((await serveIn({ home })).served).toEqual([false])

    first.child.kill('SIGKILL')
    await first.child.exited

    expect((await serveIn({ home })).served).toEqual([true])
  })
})

describe('one owner for one keeper', () => {
  it('keeps telling the owner when something else connects', async () => {
    const home = newHome()
    const owner = await connect(home)
    const kept = await exitingWith(owner, 4)
    const probe = await Bun.connect({
      unix: keeperSocketPathOf(home),
      socket: { data: () => undefined },
    })

    expect(await kept.exit()).toMatchObject({ exitCode: 4 })
    probe.end()
  })

  it('refuses a second daemon while the first holds it', async () => {
    const home = newHome()
    const owner = await connect(home)

    await expect(connect(home, 1_000)).rejects.toThrow('another daemon')

    expect(await (await exitingWith(owner, 5)).exit()).toMatchObject({ exitCode: 5 })
  })

  it('goes to the waiting daemon when the owner leaves', async () => {
    const home = newHome()
    const owner = await connect(home)
    const kept = await exitingWith(owner, 6)
    const waiting = connect(home)
    await Bun.sleep(100)

    owner.keeper.close()
    const next = await waiting

    expect(next.adopted).toBe(true)
    expect(await next.keeper.find(kept.id)?.exit()).toMatchObject({ exitCode: 6 })
    next.keeper.close()
  })

  it('is not adopted by the first daemon', async () => {
    const owner = await connect(newHome())

    expect(owner.adopted).toBe(false)
  })
})
