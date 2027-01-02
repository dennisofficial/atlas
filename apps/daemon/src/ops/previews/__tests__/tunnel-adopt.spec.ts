import { describe, expect, it } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { connectKeeper, shutdownKeeper } from '../../../keeper/connect'
import { previewsGroup } from '..'
import { linesUntil, READY_SCRIPT, tunnelCalls } from './preview-support'

const ENTRY = join(import.meta.dir, '../../../index.ts')

describe('a tunnel across a daemon replacement', () => {
  it('is adopted by the next daemon, never started a second time', async () => {
    const home = mkdtempSync(join(tmpdir(), 'atlas-tunnel-keeper-'))
    const binary = join(home, 'cloudflared')
    writeFileSync(binary, READY_SCRIPT)
    chmodSync(binary, 0o755)
    const starts = join(home, 'starts')
    const env = {
      PATH: process.env.PATH,
      START_PATH: starts,
      TOKEN_PATH: join(home, 'token-seen'),
      ARGV_PATH: join(home, 'argv'),
    }
    const daemon = async () => {
      const connected = await connectKeeper({ home, entry: ENTRY, env: process.env })
      const group = previewsGroup({
        env,
        home,
        keeper: connected.keeper,
        cloudflaredPath: binary,
      })({ publish: () => undefined })
      return { ...connected, group }
    }

    try {
      const first = await daemon()
      const before = await tunnelCalls({ group: () => first.group }).ensure('token')
      expect(before.state).toBe('up')
      await first.group.detach?.()
      await first.keeper.sync()
      first.keeper.close()

      const second = await daemon()
      const calls = tunnelCalls({ group: () => second.group })
      expect(await calls.status()).toMatchObject({
        state: 'up',
        pid: before.pid,
        upAt: before.upAt,
        restarts: 0,
      })
      expect(await calls.ensure('token')).toMatchObject({ state: 'up', pid: before.pid })
      expect(await linesUntil({ path: starts, count: 2, ms: 300 })).toHaveLength(1)
      await second.group.stop?.()
      second.keeper.close()
    } finally {
      await shutdownKeeper(home)
      rmSync(home, { recursive: true, force: true })
    }
  }, 30_000)
})
