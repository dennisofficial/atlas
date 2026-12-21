import { describe, expect, it } from 'bun:test'

import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { daemonTestEnv, spawnDaemon } from '../testing'

const entry = join(import.meta.dir, '../index.ts')

const startWithout = async (name: string): Promise<{ code: number | null; stderr: string }> => {
  const home = mkdtempSync(join(tmpdir(), 'atlas-daemon-start-'))
  try {
    const env = { ...daemonTestEnv(home), [name]: undefined }
    const child = Bun.spawn({ cmd: ['bun', entry], env, stdout: 'pipe', stderr: 'pipe' })
    const code = await child.exited
    return { code, stderr: await new Response(child.stderr).text() }
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
}

describe('daemon startup', () => {
  for (const name of ['DAEMON_TOKEN', 'ATLAS_SANDBOX_NAME']) {
    it(`refuses to start without ${name}`, async () => {
      const { code, stderr } = await startWithout(name)
      expect(code).toBe(78)
      expect(stderr.trim().split('\n')).toContain(`atlas-daemon refuses to start without ${name}`)
    })
  }
})

describe('daemon startup sweep', () => {
  it('removes the empty workload boxes that an earlier daemon leaked', async () => {
    const home = mkdtempSync(join(tmpdir(), 'atlas-daemon-sweep-'))
    try {
      const env = daemonTestEnv(home)
      const stale = join(env.ATLAS_DAEMON_CGROUP_ROOT ?? '', 'atlas-work', 'w-4242')
      mkdirSync(stale, { recursive: true })
      const old = new Date(Date.now() - 600_000)
      utimesSync(stale, old, old)

      const running = await spawnDaemon({ entry, env })
      running.child.kill('SIGKILL')
      await running.child.exited

      expect(existsSync(stale)).toBe(false)
    } finally {
      rmSync(home, { recursive: true, force: true })
    }
  }, 30_000)
})
