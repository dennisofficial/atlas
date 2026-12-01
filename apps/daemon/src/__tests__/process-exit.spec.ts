import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'bun:test'

import {
  clearWorkGroupEnv,
  emptyBoxScript,
  isAlive,
  makeWorkGroup,
  spawnInBox,
  tempRoot,
  waitForBox,
  waitUntil,
} from './box-rig'

afterEach(clearWorkGroupEnv)

describe('a managed process and its workload box', () => {
  it('removes the box at exit once it is empty', async () => {
    const root = tempRoot()
    try {
      const workGroup = makeWorkGroup(root)
      const child = spawnInBox({ script: `sleep 0.3; ${emptyBoxScript(workGroup)}`, workGroup })
      const box = await waitForBox({ workGroup, pid: child.pid })

      const exit = await child.exit()

      expect(exit.exitCode).toBe(0)
      expect(existsSync(box)).toBe(false)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }, 15_000)

  it('leaves the box alone when the process exits on its own, and keeps it while it is held', async () => {
    const root = tempRoot()
    try {
      const workGroup = makeWorkGroup(root)
      const child = spawnInBox({ script: 'sleep 0.3', workGroup })
      const box = await waitForBox({ workGroup, pid: child.pid })

      await child.exit()

      expect(existsSync(join(box, 'cgroup.kill'))).toBe(false)
      expect(existsSync(box)).toBe(true)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }, 15_000)

  it('kills the box when the process is cancelled, timed out or stopped', async () => {
    const root = tempRoot()
    try {
      const workGroup = makeWorkGroup(root)
      const child = spawnInBox({ script: 'sleep 30', workGroup })
      const box = await waitForBox({ workGroup, pid: child.pid })

      child.kill()
      await child.exit()

      expect(readFileSync(join(box, 'cgroup.kill'), 'utf8')).toBe('1')
      await waitUntil({ check: () => !isAlive(child.pid) })
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }, 15_000)

  it('lets a process that leaves the group with setsid outlive the call, and keeps its box', async () => {
    const root = tempRoot()
    try {
      const workGroup = makeWorkGroup(root)
      const pidFile = join(root, 'detached.pid')
      const child = spawnInBox({
        script: `setsid sh -c "echo \\$\\$ > ${pidFile}; exec sleep 30" >/dev/null 2>&1 & while [ ! -s ${pidFile} ]; do :; done`,
        workGroup,
      })
      const box = await waitForBox({ workGroup, pid: child.pid })

      await child.exit()
      const pid = Number(readFileSync(pidFile, 'utf8').trim())

      expect(isAlive(pid)).toBe(true)
      expect(existsSync(box)).toBe(true)
      process.kill(-pid, 'SIGKILL')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }, 15_000)

  it('kills a plain background child with the call', async () => {
    const root = tempRoot()
    try {
      const workGroup = makeWorkGroup(root)
      const pidFile = join(root, 'grouped.pid')
      const child = spawnInBox({
        script: `sleep 30 & echo $! > ${pidFile}; while [ ! -s ${pidFile} ]; do :; done`,
        workGroup,
      })
      await waitForBox({ workGroup, pid: child.pid })

      await child.exit()
      const pid = Number(readFileSync(pidFile, 'utf8').trim())

      await waitUntil({ check: () => !isAlive(pid) })
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }, 15_000)
})
