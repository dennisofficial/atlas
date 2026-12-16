import { describe, expect, it } from 'bun:test'

import { ECloudSyncKey, EPodOrigin, type PreparedOn } from '@dltech/atlas-core'
import { systemTimers } from '@dltech/atlas-host'

import type { WorkspaceConfig } from '../../config/agent-host-config'
import type { CloudVersionsReader } from '../cloud-sync'
import { PrepareSteps } from '../prepare-steps'
import { EProjectFileState, type ScopedFileMount } from '../project-files'
import { prepareControllerOf } from '../session-prepare'
import { ShellEnvCell } from '../shell-env'
import { RecordingProcessPort, StubFileSystemPort } from './workspace-fakes'

const workspace: WorkspaceConfig = {
  remoteUrl: null,
  baseBranch: null,
  additionalRepos: [],
  setupScript: '',
}

const MOUNT: ScopedFileMount = { path: '~/.config/tool.env', contents: 'x', mode: 0o600 }

const controllerOf = (args: {
  cloudVersions: CloudVersionsReader | undefined
  token?: () => Promise<string | null>
  signingKey?: Parameters<typeof prepareControllerOf>[0]['signingKey']
  mounts?: () => Promise<readonly ScopedFileMount[]>
  instanceId?: string
  preparedOn?: PreparedOn | undefined
}) =>
  prepareControllerOf({
    sessionId: 'cloud-1',
    userId: 'user-1',
    launchDirectory: '/workspace/repo',
    sandboxName: 'sandbox-cloud',
    workspace,
    paths: {
      home: '/home/atlas',
      sessionDir: '/home/atlas',
      threadDir: '/home/atlas/threads/thread-1',
      contextDir: '/home/atlas/context',
      imagesDir: '/home/atlas/images',
    },
    calls: {
      ready: async () => ({ bootId: 'boot-1', version: 'test' }),
      ackScope: async () => {},
    },
    daemon: { origin: () => EPodOrigin.Resumed, checked: async () => {} },
    processes: new RecordingProcessPort({ chunks: ['/home/user'] }),
    files: new StubFileSystemPort(),
    steps: new PrepareSteps(),
    shellEnv: new ShellEnvCell({ identityOf: async () => ({ name: 'a', email: 'a@b.c' }) }),
    refreshSecrets: async () => {},
    projectFiles: { read: args.mounts ?? (async () => [MOUNT]) },
    cloudVersions: args.cloudVersions,
    projectId: null,
    github: { read: args.token ?? (async () => null) },
    signingKey: args.signingKey,
    preparedOn: Promise.resolve(args.preparedOn),
    instanceId: async () => args.instanceId ?? 'inst-1',
    timers: { now: () => Date.now(), ...systemTimers },
    setupDeadlineMs: 30_000,
    log: undefined,
  })

describe('full prepare records the Cloud versions it mounted', () => {
  it('overlaps independent reads but takes the version snapshot before reading files and signing', async () => {
    const order: string[] = []
    const controller = controllerOf({
      cloudVersions: async () => {
        order.push('versions')
        await Promise.resolve()
        order.push('snapshot')
        return { files: '1:10', signing: '1:5' }
      },
      token: async () => {
        order.push('token')
        return null
      },
      signingKey: {
        read: async () => {
          order.push('signing')
          await Promise.resolve()
          order.push('key')
          return null
        },
      },
      mounts: async () => {
        order.push('mounts')
        return [MOUNT]
      },
    })
    expect((await controller.prepare()).ok).toBe(true)
    expect(order).toEqual(['versions', 'token', 'snapshot', 'signing', 'mounts', 'key'])
  })

  it('answers the files version with what was mounted, and the signing version', async () => {
    const order: string[] = []
    const controller = controllerOf({
      cloudVersions: async () => {
        order.push('versions')
        return { files: '1:10', signing: '1:5' }
      },
      mounts: async () => {
        order.push('mounts')
        return [MOUNT]
      },
    })
    const result = await controller.prepare()
    expect(order).toEqual(['versions', 'mounts'])
    if (!result.ok) throw new Error(result.reason)
    const files = result.cloud?.[ECloudSyncKey.Files]
    expect(files?.version).toBe('1:10')
    expect(files?.detail).toEqual([
      { path: '~/.config/tool.env', state: EProjectFileState.Written },
    ])
    expect(result.cloud?.[ECloudSyncKey.Signing]).toEqual({ version: '1:5' })
  })

  it('leaves the files version out when the mounts could not be read, so the next turn pushes them', async () => {
    const controller = controllerOf({
      cloudVersions: async () => ({ files: '1:10', signing: '1:5' }),
      mounts: async () => {
        throw new Error('database down')
      },
    })
    const result = await controller.prepare()
    if (!result.ok) throw new Error(result.reason)
    expect(result.cloud?.[ECloudSyncKey.Files]).toBeUndefined()
    expect(result.cloud?.[ECloudSyncKey.Signing]).toEqual({ version: '1:5' })
  })

  it('records no version when they cannot be read', async () => {
    const controller = controllerOf({ cloudVersions: async () => undefined })
    const result = await controller.prepare()
    if (!result.ok) throw new Error(result.reason)
    expect(result.cloud).toBeUndefined()
  })

  it('records no version without a version reader', async () => {
    const result = await controllerOf({ cloudVersions: undefined }).prepare()
    if (!result.ok) throw new Error(result.reason)
    expect(result.cloud).toBeUndefined()
  })

  it('reads no version and answers none on a reused workspace', async () => {
    let reads = 0
    const controller = controllerOf({
      preparedOn: { instanceId: 'inst-1' },
      cloudVersions: async () => {
        reads += 1
        return { files: '1:10', signing: '1:5' }
      },
    })
    const result = await controller.prepare()
    expect(result).toMatchObject({ ok: true, reused: true })
    expect(reads).toBe(0)
    if (result.ok) expect(result.cloud).toBeUndefined()
  })
})
