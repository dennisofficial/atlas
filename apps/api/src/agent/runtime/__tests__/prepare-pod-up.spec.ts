import { describe, expect, it } from 'bun:test'

import { EPodOrigin } from '@dltech/atlas-core'
import { EPodWait, systemTimers } from '@dltech/atlas-host'

import { PrepareSteps } from '../prepare-steps'
import { prepareControllerOf } from '../session-prepare'
import { ShellEnvCell } from '../shell-env'
import { RecordingProcessPort, StubFileSystemPort } from './workspace-fakes'

const rigOf = (args: { checked: () => Promise<void>; githubRead: () => Promise<null> }) =>
  prepareControllerOf({
    sessionId: 'pod-up-1',
    userId: 'user-1',
    launchDirectory: '/workspace/repo',
    sandboxName: 'sandbox-pod-up',
    workspace: { remoteUrl: null, baseBranch: null, additionalRepos: [], setupScript: '' },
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
    daemon: { origin: () => EPodOrigin.Created, checked: args.checked },
    processes: new RecordingProcessPort(),
    files: new StubFileSystemPort(),
    steps: new PrepareSteps(),
    shellEnv: new ShellEnvCell({
      identityOf: async () => ({ name: 'atlas', email: 'atlas@example.com' }),
    }),
    refreshSecrets: async () => {},
    projectFiles: undefined,
    projectId: null,
    github: { read: args.githubRead },
    signingKey: undefined,
    preparedOn: Promise.resolve(undefined),
    instanceId: async () => 'inst-1',
    timers: { now: () => Date.now(), ...systemTimers },
    setupDeadlineMs: 30_000,
    log: undefined,
  })

describe('the pod-up signal of a prepare', () => {
  it('marks the pod up once the daemon link is verified, while the setup still runs', async () => {
    const access = Promise.withResolvers<null>()
    const controller = rigOf({ checked: async () => {}, githubRead: () => access.promise })
    const preparing = controller.prepare()

    expect(await controller.workspaceGate.waitForPod()).toBe(EPodWait.Up)
    expect(controller.workspaceGate.settled).toBe('pending')

    access.resolve(null)
    expect(await preparing).toMatchObject({ ok: true })
  })

  it('does not mark the pod up before the daemon version check passes', async () => {
    const check = Promise.withResolvers<void>()
    const controller = rigOf({ checked: () => check.promise, githubRead: async () => null })
    const preparing = controller.prepare()
    let state: EPodWait | undefined
    void controller.workspaceGate.waitForPod().then((value) => {
      state = value
    })

    await Bun.sleep(20)
    expect(state).toBeUndefined()

    check.resolve()
    await preparing
    expect(state).toBe(EPodWait.Up)
  })
})
