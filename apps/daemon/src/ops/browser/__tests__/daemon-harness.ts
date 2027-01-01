import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  browserActedSchema,
  browserEndpointSchema,
  type BrowserActed,
  type BrowserEndpoint,
} from '@dltech/atlas-protocol'
import { browserInputSchema } from '@dltech/atlas-protocol/mac-link'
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

export const startBrowserDaemon = async (spec: BrowserSpec, keptHome?: string) => {
  const home = keptHome ?? mkdtempSync(join(tmpdir(), 'atlas-browser-daemon-'))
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

  const resultOf = async (key: string): Promise<unknown> => {
    const frame = await session.until(
      (candidate) => candidate.kind === 'result' && candidate.key === key,
      { label: 'browser result', timeoutMs: ENSURE_TIMEOUT_MS },
    )
    if (frame.kind !== 'result' || !('value' in frame.result)) {
      throw new Error(`the browser op failed: ${JSON.stringify(frame)}`)
    }
    return frame.result.value
  }

  return {
    askToEnsure,
    ensure: async (): Promise<BrowserEndpoint> =>
      browserEndpointSchema.parse(await resultOf(askToEnsure())),
    act: async (args: { key: string; input: Record<string, unknown> }): Promise<BrowserActed> => {
      session.send({
        kind: 'run',
        key: args.key,
        epoch: EPOCH,
        op: {
          op: 'browser.act',
          sessionId: 's',
          input: browserInputSchema.parse(args.input),
        },
      })
      return browserActedSchema.parse(await resultOf(args.key))
    },
    kill: async (): Promise<void> => {
      session.close()
      child.kill('SIGKILL')
      await child.exited
      if (keptHome === undefined) rmSync(home, { recursive: true, force: true })
    },
  }
}
