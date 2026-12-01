import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'bun:test'

import {
  clearWorkGroupEnv,
  makeWorkGroup,
  spawnInBox,
  stageStaleBoxes,
  tempRoot,
  waitForBox,
} from './box-rig'

afterEach(clearWorkGroupEnv)

describe('a managed process whose pid was used before', () => {
  it('does not report the oom kills a stale box recorded for that pid', async () => {
    const root = tempRoot()
    try {
      const workGroup = makeWorkGroup(root)
      const probe = spawnInBox({ script: 'true', workGroup })
      await probe.exit()
      stageStaleBoxes({ workGroup, afterPid: probe.pid, kills: 5, occupied: false })

      const child = spawnInBox({ script: 'sleep 0.2', workGroup })
      const exit = await child.exit()

      expect(exit.oom).toBe(false)
      expect(exit.oomKills).toBe(0)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }, 15_000)

  it('gives the command a box of its own and kills it alone when a live process holds the stale name', async () => {
    const root = tempRoot()
    try {
      const workGroup = makeWorkGroup(root)
      const probe = spawnInBox({ script: 'true', workGroup })
      await probe.exit()
      const stale = stageStaleBoxes({ workGroup, afterPid: probe.pid, kills: 5, occupied: true })

      const child = spawnInBox({ script: 'sleep 30', workGroup })
      const box = await waitForBox({ workGroup, pid: child.pid })
      child.kill()
      const exit = await child.exit()

      expect(existsSync(join(box, 'cgroup.kill'))).toBe(true)
      expect(stale.some((path) => existsSync(join(path, 'cgroup.kill')))).toBe(false)
      expect(exit.oom).toBe(false)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }, 15_000)
})
