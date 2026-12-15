import { afterEach, beforeEach } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const originalCwd = process.cwd()

type StopTunnel = () => void | Promise<void>

export function useTunnelDirectory(setup: (dir: string) => StopTunnel) {
  let stop: StopTunnel | undefined
  let dir: string

  const restore = () => {
    process.chdir(originalCwd)
    rmSync(dir, { recursive: true, force: true })
  }

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'atlas-tunnel-'))
    try {
      const cwd = join(dir, 'empty')
      mkdirSync(cwd)
      process.chdir(cwd)
      stop = setup(dir)
    } catch (error) {
      restore()
      throw error
    }
  })

  afterEach(async () => {
    if (!stop) return
    try {
      await stop()
    } finally {
      stop = undefined
      restore()
    }
  })
}
