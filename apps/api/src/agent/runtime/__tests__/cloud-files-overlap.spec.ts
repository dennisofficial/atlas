import { afterAll, describe, expect, it } from 'bun:test'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  DaemonFileSystemPort,
  DaemonProcessPort,
  RemoteCalls,
  systemTimers,
  webSocketConnector,
} from '@dltech/atlas-host'
import { sandboxNameOf } from '@dltech/atlas-pods/sandbox/sandbox-names'
import { daemonToken } from '@dltech/atlas-protocol/engine'

import { CollectingLog } from '../../__tests__/e2e-support'
import { LocalSandboxProvider } from '../../testing/local-sandbox-provider'
import { cloudFilesMounterOf } from '../cloud-files-mount'
import { EProjectFileState, type ScopedFileMount } from '../project-files'

const SECRET = 'cloud-files-overlap-secret'
const SESSION = 'cloud-files-overlap'
const VERSION = '3:1798494797696'

const root = mkdtempSync(join(tmpdir(), 'atlas-cloud-files-'))
const sandbox = new LocalSandboxProvider({ daemonSecret: SECRET })

afterAll(async () => {
  await sandbox.stopAll()
  rmSync(root, { recursive: true, force: true })
})

const openPorts = async (log: CollectingLog) => {
  const endpoint = await sandbox.wake({
    target: { sandboxSessionId: SESSION, credentials: { apiKey: 'test-key' } },
    signal: new AbortController().signal,
  })
  const calls = new RemoteCalls({
    sessionId: SESSION,
    token: daemonToken({ secret: SECRET, sandboxName: sandboxNameOf(SESSION) }),
    connector: async () => webSocketConnector({ url: endpoint.url }),
    timers: systemTimers,
    onFenced: () => {},
    log,
  })
  calls.open({ epoch: 1 })
  await calls.ready()
  return {
    calls,
    processes: new DaemonProcessPort({ calls }),
    files: new DaemonFileSystemPort({ calls }),
  }
}

const mountsOf = (folder: string): readonly ScopedFileMount[] =>
  ['one', 'two', 'three'].map((name) => ({
    path: `${folder}/${name}.env`,
    contents: `${folder}-${name}`,
    mode: 0o600,
  }))

describe('two pushes of one Cloud files version that overlap', () => {
  it('each write their own files and never answer each other', async () => {
    const launchDirectory = join(root, 'repo')
    mkdirSync(launchDirectory)
    expect(Bun.spawnSync(['git', 'init', '--quiet'], { cwd: launchDirectory }).exitCode).toBe(0)
    const log = new CollectingLog()
    const ports = await openPorts(log)
    const pushes = ['a', 'b'].map((folder) => {
      const mounts = mountsOf(folder)
      const mount = cloudFilesMounterOf({
        source: { read: async () => mounts },
        userId: 'user-1',
        projectId: 'project-1',
        launchDirectory,
        ...ports,
      })
      return { mounts, mount }
    })

    const outcomes = await Promise.all(pushes.map(({ mount }) => mount({ version: VERSION })))

    expect(log.dump('remote-calls')).not.toContain('replay diverged')
    expect(outcomes.flat().map(({ state }) => state)).toEqual(
      Array(6).fill(EProjectFileState.WrittenLocallyExcluded),
    )
    for (const { path, contents } of pushes.flatMap(({ mounts }) => mounts)) {
      const target = join(launchDirectory, path)
      expect(existsSync(target) ? readFileSync(target, 'utf8') : `${path} is missing`).toBe(
        contents,
      )
    }
    ports.calls.close()
  }, 30_000)
})
