import { describe, expect, it } from 'bun:test'

import { EPodOrigin } from '@dltech/atlas-core'
import { systemTimers } from '@dltech/atlas-host'
import type { ProcessHandle, SpawnCommand } from '@dltech/atlas-core'

import { PrepareSteps } from '../prepare-steps'
import { prepareControllerOf } from '../session-prepare'
import { ShellEnvCell } from '../shell-env'
import { RecordingProcessPort, StubFileSystemPort } from './workspace-fakes'

const stream = (): ReadableStream<Uint8Array> =>
  new ReadableStream<Uint8Array>({
    start: (sink) => sink.close(),
  })

class HeldToolchain extends RecordingProcessPort {
  inFlight = false
  readonly released = Promise.withResolvers<number>()

  override spawn(args: SpawnCommand): ProcessHandle {
    if (!args.cmd.join(' ').includes('mise install')) return super.spawn(args)
    this.inFlight = true
    return {
      stdout: stream(),
      stderr: stream(),
      exited: this.released.promise,
      terminate: () => this.released.resolve(143),
    }
  }

  release(code: number): void {
    this.released.resolve(code)
  }
}

const rigOf = (args: {
  processes: RecordingProcessPort
  githubRead?: () => Promise<null>
  setupScript?: string
}) =>
  prepareControllerOf({
    sessionId: 'files-ready-1',
    userId: 'user-1',
    launchDirectory: '/workspace/repo',
    sandboxName: 'sandbox-files-ready',
    workspace: {
      remoteUrl: null,
      baseBranch: null,
      additionalRepos: [],
      setupScript: args.setupScript ?? '',
    },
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
    daemon: { origin: () => EPodOrigin.Created, checked: async () => {} },
    processes: args.processes,
    files: new StubFileSystemPort(),
    steps: new PrepareSteps(),
    shellEnv: new ShellEnvCell({
      identityOf: async () => ({ name: 'atlas', email: 'atlas@example.com' }),
    }),
    refreshSecrets: async () => {},
    projectFiles: undefined,
    projectId: null,
    github: { read: args.githubRead ?? (async () => null) },
    signingKey: undefined,
    preparedOn: Promise.resolve(undefined),
    instanceId: async () => 'inst-1',
    timers: { now: () => Date.now(), ...systemTimers },
    setupDeadlineMs: 30_000,
    log: undefined,
  })

const until = async (ready: () => boolean): Promise<void> => {
  for (let ticks = 0; ticks < 200; ticks += 1) {
    if (ready()) return
    await Bun.sleep(1)
  }
}

describe('the files-ready signal of a prepare', () => {
  it('opens once the project files are mounted, while the toolchain install still runs', async () => {
    const processes = new HeldToolchain()
    const controller = rigOf({ processes })
    const preparing = controller.prepare()

    expect(await controller.filesReadyGate.wait()).toEqual({ state: 'prepared' })
    await until(() => processes.inFlight)
    expect(processes.inFlight).toBe(true)
    expect(controller.workspaceGate.settled).toBe('pending')

    processes.release(0)
    expect(await preparing).toMatchObject({ ok: true })
    expect(controller.workspaceGate.settled).toBe('prepared')
  })

  it('reports the prepare failure when it settled before any file was mounted', async () => {
    const controller = rigOf({
      processes: new RecordingProcessPort(),
      githubRead: async () => {
        throw new Error('no github token')
      },
    })
    const preparing = controller.prepare()

    expect(await controller.filesReadyGate.wait()).toEqual({
      state: 'failed',
      message: 'the workspace failed to prepare: no github token',
    })
    expect(await preparing).toMatchObject({ ok: false })
  })

  it('re-arms on a prepare retry after a failure and opens again', async () => {
    let reads = 0
    const controller = rigOf({
      processes: new RecordingProcessPort(),
      githubRead: async () => {
        reads += 1
        if (reads === 1) throw new Error('no github token')
        return null
      },
    })
    expect(await controller.prepare()).toMatchObject({ ok: false })
    expect(await controller.filesReadyGate.wait()).toMatchObject({ state: 'failed' })

    expect(await controller.prepare()).toMatchObject({ ok: true })
    expect(await controller.filesReadyGate.wait()).toEqual({ state: 'prepared' })
  })
})
