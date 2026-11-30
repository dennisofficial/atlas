import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { RIG_SECRET } from '../../src/agent/testing/rig-host-env'

const FARM_PREFIX = 'FARM '
const FARM_START_TIMEOUT_MS = 120_000

export type Farm = { urls: Record<string, string>; stop(): void }

export const startFarm = async (sessionIds: readonly string[]): Promise<Farm> => {
  const root = mkdtempSync(join(tmpdir(), 'atlas-host-bench-farm-'))
  const child = Bun.spawn({
    cmd: ['bun', join(import.meta.dir, 'daemon-farm.ts'), RIG_SECRET, root, ...sessionIds],
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'inherit',
  })
  const reader = child.stdout.getReader()
  const decoder = new TextDecoder()
  const deadline = Date.now() + FARM_START_TIMEOUT_MS
  let seen = ''
  while (Date.now() < deadline) {
    const { done, value } = await reader.read()
    if (done) break
    seen += decoder.decode(value, { stream: true })
    const line = seen.split('\n').find((entry) => entry.startsWith(FARM_PREFIX))
    if (line !== undefined) {
      reader.releaseLock()
      return {
        urls: JSON.parse(line.slice(FARM_PREFIX.length)) as Record<string, string>,
        stop: () => stopFarm({ child, root }),
      }
    }
  }
  stopFarm({ child, root })
  throw new Error(`daemon farm did not start: ${seen}`)
}

const stopFarm = (args: { child: { kill(signal: 'SIGKILL'): void }; root: string }): void => {
  args.child.kill('SIGKILL')
  rmSync(args.root, { recursive: true, force: true })
}
