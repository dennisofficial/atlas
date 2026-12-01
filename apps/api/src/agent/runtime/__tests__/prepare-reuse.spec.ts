import { describe, expect, it } from 'bun:test'

import { EPodOrigin, type PreparedOn } from '@dltech/atlas-core'
import { systemTimers } from '@dltech/atlas-host'

import type { WorkspaceConfig } from '../../config/agent-host-config'
import { PrepareSteps } from '../prepare-steps'
import { prepareControllerOf } from '../session-prepare'
import { ShellEnvCell } from '../shell-env'
import { RecordingProcessPort, StubFileSystemPort } from './workspace-fakes'

const LAUNCH_DIRECTORY = '/workspace/repo'

const workspace: WorkspaceConfig = {
  remoteUrl: null,
  baseBranch: null,
  additionalRepos: [],
  setupScript: '',
}

class CountingFiles extends StubFileSystemPort {
  touched = 0

  override stat(args: { path: string }): Promise<never> {
    this.touched += 1
    return super.stat(args) as Promise<never>
  }

  override writeFile(args: { path: string; content: string | Uint8Array }): Promise<void> {
    this.touched += 1
    return super.writeFile(args)
  }
}

const rigOf = (args: {
  preparedOn: PreparedOn | undefined
  instanceId: string | undefined
  origin?: EPodOrigin
  checked?: () => Promise<void>
}) => {
  const reads = { github: 0, signing: 0, secrets: 0, projectFiles: 0, steps: 0 }
  const files = new CountingFiles()
  const processes = new RecordingProcessPort()
  const steps = new PrepareSteps()
  steps.subscribe(() => {
    reads.steps += 1
  })
  const controller = prepareControllerOf({
    sessionId: 'reuse-1',
    userId: 'user-1',
    launchDirectory: LAUNCH_DIRECTORY,
    sandboxName: 'sandbox-reuse',
    workspace,
    paths: {
      home: '/home/atlas',
      sessionDir: '/home/atlas/sessions/reuse-1',
      threadDir: '/home/atlas/sessions/reuse-1/threads/thread-1',
      contextDir: '/home/atlas/sessions/reuse-1/context',
      imagesDir: '/home/atlas/sessions/reuse-1/images',
    },
    calls: {
      ready: async () => ({ bootId: 'boot-1', version: 'test' }),
      ackScope: async () => {},
    },
    daemon: {
      origin: () => args.origin ?? EPodOrigin.Resumed,
      checked: args.checked ?? (async () => {}),
    },
    processes,
    files,
    steps,
    shellEnv: new ShellEnvCell({
      identityOf: async () => ({ name: 'atlas', email: 'atlas@example.com' }),
    }),
    refreshSecrets: async () => {
      reads.secrets += 1
    },
    projectFiles: {
      read: async () => {
        reads.projectFiles += 1
        return []
      },
    },
    projectId: null,
    github: {
      read: async () => {
        reads.github += 1
        return null
      },
    },
    signingKey: {
      read: async () => {
        reads.signing += 1
        return null
      },
    },
    preparedOn: Promise.resolve(args.preparedOn),
    instanceId: async () => args.instanceId,
    timers: { now: () => Date.now(), ...systemTimers },
    setupDeadlineMs: 30_000,
    log: undefined,
  })
  return { controller, reads, files, processes }
}

describe('prepare of a workspace prepared on this instance', () => {
  it('opens the gate with no read, no write and no process once the link is ready', async () => {
    const { controller, reads, files, processes } = rigOf({
      preparedOn: { instanceId: 'inst-1' },
      instanceId: 'inst-1',
    })
    const result = await controller.prepare()
    expect(result).toMatchObject({ ok: true, reused: true, instanceId: 'inst-1' })
    expect(reads).toEqual({ github: 0, signing: 0, secrets: 0, projectFiles: 0, steps: 0 })
    expect(files.touched).toBe(0)
    expect(processes.spawned).toEqual([])
    expect(controller.workspaceGate.settled).toBe('prepared')
  })

  it('reports how long the link, its parts and the decision took', async () => {
    const { controller } = rigOf({
      preparedOn: { instanceId: 'inst-1' },
      instanceId: 'inst-1',
    })
    const result = await controller.prepare()
    if (!result.ok) throw new Error(result.reason)
    expect(Object.keys(result.timings ?? {}).sort()).toEqual([
      'link',
      'linkReady',
      'reuse',
      'verify',
    ])
  })

  it('treats a workspace prepared before instances were recorded as this instance', async () => {
    const { controller } = rigOf({ preparedOn: { instanceId: undefined }, instanceId: 'inst-9' })
    expect(await controller.prepare()).toMatchObject({ ok: true, reused: true })
  })
})

describe('prepare on a pod this wake created', () => {
  it('sets up in full even when the record holds no instance id', async () => {
    const { controller, reads } = rigOf({
      preparedOn: { instanceId: undefined },
      instanceId: 'inst-9',
      origin: EPodOrigin.Created,
    })
    const result = await controller.prepare()
    expect(result.ok && result.reused).toBeFalsy()
    expect(reads.github).toBe(1)
  })

  it('sets up in full when the id could not be read and the record holds none', async () => {
    const { controller } = rigOf({
      preparedOn: { instanceId: undefined },
      instanceId: undefined,
      origin: EPodOrigin.Created,
    })
    const result = await controller.prepare()
    expect(result.ok && result.reused).toBeFalsy()
  })

  it('sets up in full when the pod origin is unknown and the record holds no instance id', async () => {
    const { controller } = rigOf({
      preparedOn: { instanceId: undefined },
      instanceId: 'inst-9',
      origin: EPodOrigin.Unknown,
    })
    const result = await controller.prepare()
    expect(result.ok && result.reused).toBeFalsy()
  })
})

describe('prepare waits for the daemon version check', () => {
  it('keeps the gate shut until the check settles', async () => {
    const check = Promise.withResolvers<void>()
    const { controller } = rigOf({
      preparedOn: { instanceId: 'inst-1' },
      instanceId: 'inst-1',
      checked: () => check.promise,
    })
    let settled = false
    void controller.prepare().then(() => {
      settled = true
    })
    await Bun.sleep(20)
    expect(settled).toBe(false)
    check.resolve()
    await Bun.sleep(5)
    expect(settled).toBe(true)
  })

  it('fails the prepare with the reason when the check rejects', async () => {
    const { controller, reads } = rigOf({
      preparedOn: { instanceId: 'inst-1' },
      instanceId: 'inst-1',
      checked: async () => {
        throw new Error('daemon is newer than this host')
      },
    })
    expect(await controller.prepare()).toEqual({
      ok: false,
      reason: 'daemon is newer than this host',
    })
    expect(reads.github).toBe(0)
  })
})

describe('prepare of a workspace that this instance never saw', () => {
  it('sets it up in full on another instance and records that instance', async () => {
    const { controller, reads } = rigOf({
      preparedOn: { instanceId: 'inst-1' },
      instanceId: 'inst-2',
    })
    const result = await controller.prepare()
    expect(result).toMatchObject({ ok: true, instanceId: 'inst-2' })
    if (result.ok) {
      expect(result.reused).toBeUndefined()
      expect(Object.keys(result.timings ?? {})).toEqual(
        expect.arrayContaining(['link', 'reuse', 'access', 'check']),
      )
    }
    expect(reads.github).toBe(1)
    expect(reads.signing).toBe(1)
    expect(reads.secrets).toBe(1)
    expect(reads.projectFiles).toBe(1)
  })

  it('sets up a session that was never prepared', async () => {
    const { controller, reads } = rigOf({ preparedOn: undefined, instanceId: 'inst-1' })
    expect(await controller.prepare()).toMatchObject({ ok: true, instanceId: 'inst-1' })
    expect(reads.github).toBe(1)
  })

  it('sets up in full when the instance cannot be read', async () => {
    const { controller } = rigOf({ preparedOn: { instanceId: 'inst-1' }, instanceId: undefined })
    const result = await controller.prepare()
    expect(result.ok && result.reused).toBeFalsy()
  })
})
