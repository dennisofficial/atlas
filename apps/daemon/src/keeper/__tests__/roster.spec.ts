import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'bun:test'

import { WORKLOAD_CGROUP_ENV } from '@dltech/atlas-sandbox'

import { connectKeeper, shutdownKeeper } from '../connect'
import { killKeeper } from '../identity'
import { ECaptureKind } from '../protocol'

const ENTRY = join(import.meta.dir, '../../index.ts')

const homes: string[] = []

afterEach(async () => {
  for (const home of homes.splice(0)) {
    await shutdownKeeper(home)
    rmSync(home, { recursive: true, force: true })
  }
})

describe('work left behind by a dead keeper', () => {
  it('gets cgroup.kill written for its whole box, on a plain directory that stands in for one', async () => {
    const home = mkdtempSync(join(tmpdir(), 'atlasbox'))
    homes.push(home)
    const workGroup = join(home, 'atlaswork')
    mkdirSync(workGroup)
    const env = { ...process.env, [WORKLOAD_CGROUP_ENV]: workGroup }
    const args = { home, entry: ENTRY, env }
    const first = await connectKeeper(args)
    const kept = await first.keeper.spawn({
      id: 'work',
      cmd: ['/bin/sh', '-c', `echo ${workGroup}/w-$$-*; exec sleep 60`],
      env,
      capture: { kind: ECaptureKind.Stream, windowBytes: 4096, lossless: false },
      meta: null,
    })
    const box = await new Promise<string>((resolve) => {
      kept.onData(({ bytes }) => resolve(Buffer.from(bytes).toString().trim()))
    })
    expect(existsSync(join(box, 'cgroup.procs'))).toBe(true)

    expect(killKeeper(home)).toBe(true)
    await first.closed
    const next = await connectKeeper(args)

    expect(readFileSync(join(box, 'cgroup.kill'), 'utf8')).toBe('1')
    next.keeper.close()
  }, 20_000)
})
