import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'bun:test'

import type { KeptProcess } from '../kept-process'
import { localKeeper } from '../local'
import { ECaptureKind, type KeeperCapture } from '../protocol'

const OLD_BYTES = 512 * 1024
const SETTLE_MS = 400

const homes: string[] = []

afterEach(() => {
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true })
})

const newFile = (): string => {
  const home = mkdtempSync(join(tmpdir(), 'atlas-replaced-'))
  homes.push(home)
  return join(home, 'output')
}

const NOISY = ['/bin/sh', '-c', `head -c ${OLD_BYTES} /dev/zero | tr '\\0' o; exec sleep 30`]
const QUIET = ['/bin/sh', '-c', 'echo new']

const replacedAtFirstNews = async (args: {
  capture: KeeperCapture
  watch(process: KeptProcess, handleNews: () => void): void
  atRelease?: (() => void) | undefined
  follow(replacement: KeptProcess): void
}): Promise<void> => {
  const keeper = localKeeper()
  const spawn = (cmd: string[]) =>
    keeper.spawn({ id: 'same', cmd, env: process.env, capture: args.capture, meta: null })
  const first = await spawn(NOISY)
  let spawning: Promise<KeptProcess> | undefined
  await new Promise<void>((resolve) => {
    args.watch(first, () => {
      if (spawning !== undefined) return
      keeper.release('same')
      args.atRelease?.()
      spawning = spawn(QUIET).then((next) => {
        args.follow(next)
        return next
      })
      resolve()
    })
  })
  if (spawning === undefined) throw new Error('nothing replaced the first process')
  const replacement = await spawning
  await replacement.exit()
  await Bun.sleep(SETTLE_MS)
}

describe('the output of a released process', () => {
  it('does not reach the process that took its id', async () => {
    const received: Buffer[] = []

    await replacedAtFirstNews({
      capture: { kind: ECaptureKind.Stream, windowBytes: 4 * OLD_BYTES, lossless: true },
      watch: (first, handleNews) => first.onData(handleNews),
      follow: (next) => next.onData(({ bytes }) => received.push(Buffer.from(bytes))),
    })

    expect(Buffer.concat(received).toString()).toBe('new\n')
  })

  it('does not count as growth of the process that took its id', async () => {
    const path = newFile()
    const totals: number[] = []

    await replacedAtFirstNews({
      capture: { kind: ECaptureKind.File, path },
      watch: (first, handleNews) =>
        first.onGrowth(() => {
          if (first.total > 0) handleNews()
        }),
      follow: (next) => next.onGrowth(() => totals.push(next.total)),
    })

    expect(totals.filter((total) => total > 4)).toEqual([])
  })

  it('is not written to the file that the replacement uses', async () => {
    const path = newFile()
    let atRelease = ''

    await replacedAtFirstNews({
      capture: { kind: ECaptureKind.File, path, limitBytes: 16, tailBytes: 16 },
      watch: (first, handleNews) =>
        first.onGrowth(() => {
          if (first.total > 16) handleNews()
        }),
      atRelease: () => {
        atRelease = readFileSync(path, 'utf8')
      },
      follow: () => undefined,
    })

    expect(readFileSync(path, 'utf8')).toBe(`${atRelease}new\n`)
  })
})
