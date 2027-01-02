import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'bun:test'

import { connectKeeper, shutdownKeeper, type ConnectedKeeper } from '../connect'
import type { KeptProcess } from '../kept-process'
import { LineWriter } from '../lines'
import { ECaptureKind, EOutputStream } from '../protocol'

const ENTRY = join(import.meta.dir, '../../index.ts')
const MIB = 1024 * 1024
const LINES = 1_500_000

const homes: string[] = []

afterEach(async () => {
  for (const home of homes.splice(0)) {
    await shutdownKeeper(home)
    rmSync(home, { recursive: true, force: true })
  }
})

const newHome = (): string => {
  const home = mkdtempSync(join(tmpdir(), 'atlas-flow-'))
  homes.push(home)
  return home
}

const connect = (home: string): Promise<ConnectedKeeper> =>
  connectKeeper({ home, entry: ENTRY, env: process.env })

const streaming = (args: {
  connected: ConnectedKeeper
  script: string
  lossless: boolean
}): Promise<KeptProcess> =>
  args.connected.keeper.spawn({
    id: 'stream',
    cmd: ['/bin/sh', '-c', args.script],
    env: process.env,
    capture: { kind: ECaptureKind.Stream, windowBytes: MIB, lossless: args.lossless },
    meta: null,
  })

const writtenBy = (pid: number): number =>
  Number(/wchar: (\d+)/.exec(readFileSync(`/proc/${pid}/io`, 'utf8'))?.[1])

const linesOf = (kept: KeptProcess) => {
  const window = kept.windowOf(EOutputStream.Stdout)
  const numbers: number[] = []
  let partial = ''
  let skip = window.partialHead
  kept.onData(({ bytes }) => {
    const parts = (partial + Buffer.from(bytes).toString()).split('\n')
    partial = parts.pop() ?? ''
    for (const part of parts) {
      if (skip) skip = false
      else numbers.push(Number(part))
    }
  })
  return { numbers, droppedLines: window.droppedLines }
}

const unbrokenTo = (numbers: readonly number[], last: number): boolean =>
  numbers.at(-1) === last && numbers.every((value, at) => value === (numbers[0] ?? 0) + at)

describe('a daemon that lags behind its keeper', () => {
  it('holds a lossless process instead of queueing its output', async () => {
    const connected = await connect(newHome())
    const kept = await streaming({
      connected,
      script: 'exec head -c 200000000 /dev/zero',
      lossless: true,
    })
    await Bun.sleep(700)

    expect(kept.running).toBe(true)
    expect(writtenBy(kept.pid)).toBeLessThan(4 * MIB)
    connected.keeper.close()
  }, 20_000)

  it('misses nothing when it is replaced while output waits', async () => {
    const home = newHome()
    const first = await connect(home)
    await streaming({ connected: first, script: `seq 1 ${LINES}`, lossless: true })
    await Bun.sleep(500)
    first.keeper.close()

    const next = await connect(home)
    const kept = next.keeper.find('stream')
    if (kept === undefined) throw new Error('no stream')
    const { numbers, droppedLines } = linesOf(kept)
    await kept.exit()

    expect(droppedLines).toBe(0)
    expect(numbers[0]).toBe(1)
    expect(unbrokenTo(numbers, LINES)).toBe(true)
    next.keeper.close()
  }, 20_000)

  it('misses nothing when it is replaced after reading part of the stream', async () => {
    const home = newHome()
    const first = await connect(home)
    const spawned = await streaming({ connected: first, script: `seq 1 ${LINES}`, lossless: true })
    const early = linesOf(spawned)
    while (early.numbers.length < 200_000) await Bun.sleep(1)
    first.keeper.close()
    const read = early.numbers.length
    await Bun.sleep(200)

    const next = await connect(home)
    const kept = next.keeper.find('stream')
    if (kept === undefined) throw new Error('no stream')
    const late = linesOf(kept)
    await kept.exit()

    expect(late.numbers[0]).toBeLessThanOrEqual(read + 1)
    expect(unbrokenTo(late.numbers, LINES)).toBe(true)
    next.keeper.close()
  }, 20_000)

  it('never holds a lossy process, and drops what the daemon cannot take', async () => {
    const connected = await connect(newHome())
    const kept = await streaming({
      connected,
      script: 'exec head -c 50000000 /dev/zero',
      lossless: false,
    })
    await kept.exit()
    let received = 0
    kept.onData(({ bytes }) => {
      received += bytes.length
    })

    expect(received).toBeLessThan(2 * MIB)
    connected.keeper.close()
  }, 20_000)
})

describe('a notice that a newer one replaces', () => {
  it('is not queued twice', () => {
    const written: string[] = []
    let open = false
    const writer = new LineWriter({
      write: (data) => {
        if (!open) return 0
        written.push(Buffer.from(data).toString())
        return data.length
      },
      end: () => undefined,
    })
    writer.send({ first: true })
    for (let size = 1; size <= 1_000; size += 1) writer.send({ size }, 'grew:a')
    writer.send({ exit: true })

    open = true
    writer.flush()

    expect(written).toEqual(['{"first":true}\n', '{"size":1000}\n', '{"exit":true}\n'])
  })
})
