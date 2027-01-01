import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { browserEndpointSchema, type BrowserEndpoint } from '@dltech/atlas-protocol'
import type { DaemonSession } from '@dltech/atlas-protocol/testing'

import { connectWebSocket, daemonTestEnv, daemonTestToken, spawnDaemon } from '../../../testing'
import { layoutOf } from '../account'
import { browsersOn, displayHolders, listProcesses, type PodProcess } from '../processes'
import { BROWSER_SPEC_ENV, type BrowserSpec } from './browser-daemon'

const ENTRY = join(import.meta.dir, 'browser-daemon.ts')
const EPOCH = 1
const ENSURE_TIMEOUT_MS = 25_000

export const browsersAndDisplaysOf = async (
  dir: string,
): Promise<{ browsers: PodProcess[]; displays: PodProcess[] }> => {
  const { profile, authFile } = layoutOf(dir)
  const processes = await listProcesses()
  return {
    browsers: browsersOn({ processes, profile }),
    displays: displayHolders({ processes, authFile }),
  }
}

export const startBrowserDaemon = async (spec: BrowserSpec) => {
  const home = mkdtempSync(join(tmpdir(), 'atlas-browser-daemon-'))
  const { child, port } = await spawnDaemon({
    entry: ENTRY,
    env: { ...daemonTestEnv(home), [BROWSER_SPEC_ENV]: JSON.stringify(spec) },
  })
  const session: DaemonSession = await connectWebSocket(port)
  session.send({ kind: 'hello', sessionId: 's', epoch: EPOCH, token: daemonTestToken() })
  await session.until((frame) => frame.kind === 'hello-reply', { label: 'hello-reply' })

  const askToEnsure = (): string => {
    const key = crypto.randomUUID()
    session.send({ kind: 'run', key, epoch: EPOCH, op: { op: 'browser.ensure' } })
    return key
  }

  return {
    askToEnsure,
    ensure: async (): Promise<BrowserEndpoint> => {
      const key = askToEnsure()
      const frame = await session.until(
        (candidate) => candidate.kind === 'result' && candidate.key === key,
        { label: 'browser.ensure result', timeoutMs: ENSURE_TIMEOUT_MS },
      )
      if (frame.kind !== 'result' || !('value' in frame.result)) {
        throw new Error(`browser.ensure failed: ${JSON.stringify(frame)}`)
      }
      return browserEndpointSchema.parse(frame.result.value)
    },
    kill: async (): Promise<void> => {
      session.close()
      child.kill('SIGKILL')
      await child.exited
      rmSync(home, { recursive: true, force: true })
    },
  }
}
