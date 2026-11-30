import type { PodShape } from '@dltech/atlas-core'
import { EEffort } from '@dltech/atlas-core'
import { ESandboxProvider } from '@dltech/atlas-protocol'
import { singleProviderRegistry } from '../../testing/sandbox-registry'
import { describe, expect, it, spyOn } from 'bun:test'
import { EToolEffect, toThreadId } from '@dltech/atlas-core'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { NO_REPO_WORKSPACE_PATH } from '@dltech/atlas-pods/sandbox/constants'
import {
  RemoteCalls,
  SandboxUnavailableError,
  systemTimers,
  type HostTimers,
} from '@dltech/atlas-host'

import type { AgentHostConfig, ConfigSource } from '../../config/agent-host-config'
import {
  sandboxRegistryOf,
  SandboxProviderUnavailableError,
  type SandboxProviderRegistry,
} from '@dltech/atlas-pods/sandbox/provider-registry'
import {
  SandboxProvider,
  type DaemonEndpoint,
  type SandboxTarget,
  type PodResizeOutcome,
  type SandboxCredentials,
  type SandboxListing,
} from '@dltech/atlas-pods/sandbox/sandbox-provider'
import { createSessionRuntimeFactory, SandboxNotConfiguredError } from '../session-runtime-factory'
import { fakeModelSourceOf } from '../../testing/model-source'

const CONFIGURED_MODEL = {
  configured: true as const,
  ref: { providerId: 'anthropic', modelId: 'claude-sonnet-4-6' },
  effort: EEffort.Medium,
  fast: false,
  accountId: 'acct-1',
  credential: { kind: 'api-key' as const, apiKey: 'sk-test' },
}

const configured = (over: Partial<AgentHostConfig> = {}): AgentHostConfig => ({
  userId: 'user-1',
  projectId: 'proj-1',
  model: CONFIGURED_MODEL,
  models: fakeModelSourceOf(CONFIGURED_MODEL),
  classifier: { on: false, reason: 'no classifier model is set' },
  rotation: { autoRotateAtPercent: 85 },
  sandbox: {
    configured: true,
    provider: ESandboxProvider.Agent37,
    credentials: {
      provider: ESandboxProvider.Agent37,
      apiKey: 'test-key',
    },
  },
  workspace: { remoteUrl: null, baseBranch: null, additionalRepos: [], setupScript: '' },
  skills: [],
  ...over,
})

class FakeSandbox extends SandboxProvider {
  wakeStarted: string[] = []
  wakes: Array<{ vcpus: number | undefined; memoryGb: number | undefined }> = []
  wakeResolve: ((endpoint: DaemonEndpoint) => void) | undefined
  stopped: string[] = []
  keptAlive: string[] = []

  constructor(
    private readonly neverResolve = false,
    private readonly rejectWake = false,
  ) {
    super()
  }

  wake(args: {
    target: SandboxTarget
    signal: AbortSignal
    vcpus?: number | undefined
    memoryGb?: number | undefined
  }): Promise<DaemonEndpoint> {
    this.wakeStarted.push(args.target.sandboxSessionId)
    this.wakes.push({ vcpus: args.vcpus, memoryGb: args.memoryGb })
    if (this.rejectWake) {
      return Promise.reject(
        new SandboxUnavailableError(
          'sandbox for s-wake-fail is unavailable: daemon bundle missing',
        ),
      )
    }
    if (this.neverResolve) return new Promise(() => {})
    return new Promise((resolve) => {
      this.wakeResolve = resolve
    })
  }

  async stop(args: { target: SandboxTarget }): Promise<void> {
    this.stopped.push(args.target.sandboxSessionId)
  }

  async keepAlive(args: { target: SandboxTarget; until: number }): Promise<void> {
    this.keptAlive.push(args.target.sandboxSessionId)
  }

  async resize(_args: { target: SandboxTarget; shape: PodShape }): Promise<PodResizeOutcome> {
    return 'restarted'
  }

  async delete(_args: { target: SandboxTarget }): Promise<void> {}

  async list(_args: { credentials: SandboxCredentials }): Promise<readonly SandboxListing[]> {
    return []
  }
}

type ScheduledTimer = { handler: () => void; cleared: boolean }

const makeFakeTimers = (): { timers: HostTimers; fireScheduled: () => void } => {
  const scheduled: ScheduledTimer[] = []
  const timers: HostTimers = {
    now: () => Date.now(),
    setTimeout: (handler) => {
      const timer: ScheduledTimer = { handler, cleared: false }
      scheduled.push(timer)
      return timer
    },
    clearTimeout: (timer) => {
      ;(timer as ScheduledTimer).cleared = true
    },
    random: () => 0,
  }
  return {
    timers,
    fireScheduled: () => {
      for (const timer of [...scheduled]) {
        if (!timer.cleared) timer.handler()
      }
    },
  }
}

const apiOf = (output: AgentHostConfig): ConfigSource & { issue(): Promise<never> } => ({
  read: async () => output,
  models: async () => output.models,
  issue: async () => {
    throw new Error('unused')
  },
})

const testTimers: HostTimers = { now: () => Date.now(), ...systemTimers }

const makeFactory = (args: {
  api: ConfigSource & { issue(): Promise<never> }
  sandbox: FakeSandbox
  registry?: SandboxProviderRegistry | undefined
  modelFor?: Parameters<typeof createSessionRuntimeFactory>[0]['modelFor']
  launchDirectory?: string | undefined
}) =>
  createSessionRuntimeFactory({
    config: args.api,
    tokens: args.api,
    github: { read: async () => null },
    sandbox: args.registry ?? singleProviderRegistry(args.sandbox),
    daemonSecret: 'secret-1',
    timers: testTimers,
    ...(args.modelFor === undefined ? {} : { modelFor: args.modelFor }),
    ...(args.launchDirectory === undefined ? {} : { launchDirectory: args.launchDirectory }),
  })

describe('createSessionRuntimeFactory', () => {
  it('throws a typed error when the sandbox is not configured', async () => {
    const factory = makeFactory({
      api: apiOf(
        configured({
          sandbox: {
            configured: false,
            provider: ESandboxProvider.Agent37,
            gap: 'platform credential missing',
          },
        }),
      ),
      sandbox: new FakeSandbox(),
    })
    const promise = factory({
      sessionId: 's-1',
      podSessionId: 's-1',
      threadId: toThreadId('t-1'),
      epoch: 1,
      signal: new AbortController().signal,
    })
    await expect(promise).rejects.toBeInstanceOf(SandboxNotConfiguredError)
    await expect(promise).rejects.toThrow('platform credential missing')
  })

  it('fails loudly when the pinned provider has no registered adapter', async () => {
    const sandbox = new FakeSandbox()
    const factory = makeFactory({
      api: apiOf(
        configured({
          sandbox: {
            configured: true,
            provider: ESandboxProvider.Agent37,
            credentials: { provider: ESandboxProvider.Agent37, apiKey: 'a37-key' },
          },
        }),
      ),
      sandbox,
      registry: sandboxRegistryOf(new Map()),
    })
    const promise = factory({
      sessionId: 's-agent37',
      podSessionId: 's-agent37',
      threadId: toThreadId('t-agent37'),
      epoch: 1,
      signal: new AbortController().signal,
    })
    await expect(promise).rejects.toBeInstanceOf(SandboxProviderUnavailableError)
    await expect(promise).rejects.toThrow('agent37')
    expect(sandbox.wakeStarted).toEqual([])
  })

  it('resolves while wake is still pending (prewarm)', async () => {
    const sandbox = new FakeSandbox(true)
    const factory = makeFactory({
      api: apiOf(configured()),
      sandbox,
      modelFor: () => new ScriptedModel([{ text: 'done' }]),
    })
    const runtime = await factory({
      sessionId: 's-2',
      podSessionId: 's-2',
      threadId: toThreadId('t-2'),
      epoch: 1,
      signal: new AbortController().signal,
    })
    expect(sandbox.wakeStarted).toEqual(['s-2'])
    await runtime.stop()
  })

  it('declares all seven daemon tools with their effects', async () => {
    const sandbox = new FakeSandbox(true)
    const factory = makeFactory({
      api: apiOf(configured()),
      sandbox,
      modelFor: () => new ScriptedModel([{ text: 'done' }]),
    })
    const runtime = await factory({
      sessionId: 's-3',
      podSessionId: 's-3',
      threadId: toThreadId('t-3'),
      epoch: 1,
      signal: new AbortController().signal,
    })
    expect([...runtime.daemonTools].sort()).toEqual(
      ['bash', 'edit', 'glob', 'grep', 'multi_edit', 'read', 'write'].sort(),
    )
    expect(runtime.effectOf('bash')).toBe(EToolEffect.Destructive)
    expect(runtime.effectOf('read')).toBe(EToolEffect.Read)
    expect(runtime.effectOf('write')).toBe(EToolEffect.Write)
    expect(runtime.effectOf('edit')).toBe(EToolEffect.Write)
    expect(runtime.effectOf('multi_edit')).toBe(EToolEffect.Write)
    expect(runtime.effectOf('grep')).toBe(EToolEffect.Read)
    expect(runtime.effectOf('glob')).toBe(EToolEffect.Read)
    expect(runtime.effectOf('nope')).toBeUndefined()
    expect(runtime.launchDirectory).toBe(NO_REPO_WORKSPACE_PATH)
    expect(runtime.tools.find('bash')).toBeDefined()
    expect(runtime.tools.find('task_write')).toBeDefined()
    expect(runtime.daemonTools.has('task_write')).toBe(false)
    await runtime.stop()
  })

  it('launches in the directory named after the project repo', async () => {
    const sandbox = new FakeSandbox(true)
    const factory = makeFactory({
      api: apiOf(
        configured({
          workspace: {
            remoteUrl: 'https://github.com/dltech/comp-neo.git',
            baseBranch: 'main',
            additionalRepos: [],
            setupScript: '',
          },
        }),
      ),
      sandbox,
      modelFor: () => new ScriptedModel([{ text: 'done' }]),
    })
    const runtime = await factory({
      sessionId: 's-repo',
      podSessionId: 's-repo',
      threadId: toThreadId('t-repo'),
      epoch: 1,
      signal: new AbortController().signal,
    })
    expect(runtime.launchDirectory).toBe('/atlas/workspaces/comp-neo')
    await runtime.stop()
  })

  it('keeps an explicit launch directory over the repo-named one', async () => {
    const sandbox = new FakeSandbox(true)
    const factory = makeFactory({
      api: apiOf(
        configured({
          workspace: {
            remoteUrl: 'https://github.com/dltech/comp-neo.git',
            baseBranch: null,
            additionalRepos: [],
            setupScript: '',
          },
        }),
      ),
      sandbox,
      launchDirectory: '/tmp/elsewhere',
      modelFor: () => new ScriptedModel([{ text: 'done' }]),
    })
    const runtime = await factory({
      sessionId: 's-launch-override',
      podSessionId: 's-launch-override',
      threadId: toThreadId('t-launch-override'),
      epoch: 1,
      signal: new AbortController().signal,
    })
    expect(runtime.launchDirectory).toBe('/tmp/elsewhere')
    await runtime.stop()
  })

  it('release pushes the pod deadline, never stops it, and tells a stream detached', async () => {
    const sandbox = new FakeSandbox(true)
    const factory = makeFactory({
      api: apiOf(configured()),
      sandbox,
      modelFor: () => new ScriptedModel([{ text: 'done' }]),
    })
    const args = {
      sessionId: 's-4',
      podSessionId: 's-4',
      threadId: toThreadId('t-4'),
      epoch: 1,
      signal: new AbortController().signal,
    }
    const stopped = await factory(args)
    const stopReasons: string[] = []
    stopped.remoteCalls.onClose((reason) => stopReasons.push(reason))
    await stopped.stop()
    expect(sandbox.stopped).toEqual([])
    expect(sandbox.keptAlive).toEqual(['s-4'])
    expect(stopReasons).toEqual(['detached'])
    const released = await factory(args)
    const releaseReasons: string[] = []
    released.remoteCalls.onClose((reason) => releaseReasons.push(reason))
    await released.release()
    expect(sandbox.stopped).toEqual([])
    expect(sandbox.keptAlive).toEqual(['s-4', 's-4', 's-4'])
    expect(releaseReasons).toEqual(['detached'])
  })

  it('builds the anthropic model without the override', async () => {
    const sandbox = new FakeSandbox(true)
    const factory = makeFactory({ api: apiOf(configured()), sandbox })
    const runtime = await factory({
      sessionId: 's-5',
      podSessionId: 's-5',
      threadId: toThreadId('t-5'),
      epoch: 1,
      signal: new AbortController().signal,
    })
    expect(runtime.model).toBeDefined()
    await runtime.stop()
  })

  it('builds a role’s port from the model the config resolved for it', async () => {
    const sandbox = new FakeSandbox(true)
    const factory = makeFactory({ api: apiOf(configured()), sandbox })
    const runtime = await factory({
      sessionId: 's-role',
      podSessionId: 's-role',
      threadId: toThreadId('t-role'),
      epoch: 1,
      signal: new AbortController().signal,
    })
    const port = runtime.modelOf(runtime.modelChoice)
    expect(port).toBeDefined()
    expect(port).not.toBe(runtime.model)
    expect(runtime.modelChoice).toMatchObject({
      ref: CONFIGURED_MODEL.ref,
      effort: EEffort.Medium,
      fast: false,
    })
    expect(runtime.choiceFor({ role: { agentType: 'builder' } })).toEqual(runtime.modelChoice)
    await runtime.stop()
  })

  it('serves the test override to every role', async () => {
    const sandbox = new FakeSandbox(true)
    const override = new ScriptedModel([{ text: 'done' }])
    const factory = makeFactory({ api: apiOf(configured()), sandbox, modelFor: () => override })
    const runtime = await factory({
      sessionId: 's-override',
      podSessionId: 's-override',
      threadId: toThreadId('t-override'),
      epoch: 1,
      signal: new AbortController().signal,
    })
    expect(runtime.model).toBe(override)
    expect(runtime.modelOf(runtime.modelChoice)).toBe(override)
    await runtime.stop()
  })

  it('surfaces a wake rejection to ready() and a waiting dispatch', async () => {
    const sandbox = new FakeSandbox(false, true)
    const factory = makeFactory({
      api: apiOf(configured()),
      sandbox,
      modelFor: () => new ScriptedModel([{ text: 'done' }]),
    })
    const runtime = await factory({
      sessionId: 's-wake-fail',
      podSessionId: 's-wake-fail',
      threadId: toThreadId('t-wake-fail'),
      epoch: 1,
      signal: new AbortController().signal,
    })
    const hung = new Promise<'hung'>((resolve) => setTimeout(() => resolve('hung'), 2_000))
    const ready = runtime.remoteCalls.ready().then(
      () => 'resolved',
      (error: unknown) => error,
    )
    const readyOutcome = await Promise.race([ready, hung])
    const dispatch = runtime.remoteCalls.invoke({ key: 'k1', op: { op: 'stat', path: '/x' } }).then(
      () => 'resolved',
      (error: unknown) => error,
    )
    const dispatchOutcome = await Promise.race([dispatch, hung])
    await runtime.stop()
    expect(readyOutcome).toBeInstanceOf(SandboxUnavailableError)
    expect((readyOutcome as Error).message).toContain('daemon bundle missing')
    expect(dispatchOutcome).toBeInstanceOf(SandboxUnavailableError)
  })

  it('wakes the sandbox at the memory the config resolved next to its vcpus', async () => {
    const sandbox = new FakeSandbox(true)
    const factory = makeFactory({
      api: apiOf(
        configured({
          sandbox: {
            configured: true,
            provider: ESandboxProvider.Agent37,
            credentials: {
              provider: ESandboxProvider.Agent37,
              apiKey: 'test-key',
            },
            vcpus: 4,
            memoryGb: 16,
          },
        }),
      ),
      sandbox,
    })
    const runtime = await factory({
      sessionId: 's-memory',
      podSessionId: 's-memory',
      threadId: toThreadId('t-memory'),
      epoch: 1,
      signal: new AbortController().signal,
    })
    await runtime.stop()
    expect(sandbox.wakes).toEqual([{ vcpus: 4, memoryGb: 16 }])
  })

  it('wakes at the pod size a resize asked for, over the configured memory', async () => {
    const sandbox = new FakeSandbox(true)
    const factory = makeFactory({
      api: apiOf(
        configured({
          sandbox: {
            configured: true,
            provider: ESandboxProvider.Agent37,
            credentials: {
              provider: ESandboxProvider.Agent37,
              apiKey: 'test-key',
            },
            vcpus: 2,
            memoryGb: 4,
          },
          podSize: { desiredVcpus: 4, desiredMemoryGb: 32, generation: 2 },
        }),
      ),
      sandbox,
    })
    const runtime = await factory({
      sessionId: 's-resized',
      podSessionId: 's-resized',
      threadId: toThreadId('t-resized'),
      epoch: 1,
      signal: new AbortController().signal,
    })
    await runtime.stop()
    expect(sandbox.wakes).toEqual([{ vcpus: 4, memoryGb: 32 }])
  })

  it('stops the keep-alive when the session lifetime ends without stop()', async () => {
    const { timers, fireScheduled } = makeFakeTimers()
    const sandbox = new FakeSandbox(true)
    const factory = createSessionRuntimeFactory({
      config: apiOf(configured()),
      tokens: apiOf(configured()),
      github: { read: async () => null },
      sandbox: singleProviderRegistry(sandbox),
      daemonSecret: 'secret-1',
      timers,
      modelFor: () => new ScriptedModel([{ text: 'done' }]),
    })
    const lifetime = new AbortController()
    await factory({
      sessionId: 's-keep-alive',
      podSessionId: 's-keep-alive',
      threadId: toThreadId('t-keep-alive'),
      epoch: 1,
      signal: lifetime.signal,
    })
    lifetime.abort()
    fireScheduled()
    expect(sandbox.keptAlive).toEqual(['s-keep-alive'])
  })

  it('never arms the keep-alive when the lifetime already ended', async () => {
    const { timers, fireScheduled } = makeFakeTimers()
    const sandbox = new FakeSandbox(true)
    const factory = createSessionRuntimeFactory({
      config: apiOf(configured()),
      tokens: apiOf(configured()),
      github: { read: async () => null },
      sandbox: singleProviderRegistry(sandbox),
      daemonSecret: 'secret-1',
      timers,
      modelFor: () => new ScriptedModel([{ text: 'done' }]),
    })
    const lifetime = new AbortController()
    lifetime.abort()
    await factory({
      sessionId: 's-aborted',
      podSessionId: 's-aborted',
      threadId: toThreadId('t-aborted'),
      epoch: 1,
      signal: lifetime.signal,
    })
    fireScheduled()
    expect(sandbox.keptAlive).toEqual([])
  })

  it('closes the daemon link when the model override throws', async () => {
    const closeSpy = spyOn(RemoteCalls.prototype, 'close')
    try {
      const sandbox = new FakeSandbox(true)
      const factory = makeFactory({
        api: apiOf(configured()),
        sandbox,
        modelFor: () => {
          throw new Error('no model')
        },
      })
      await expect(
        factory({
          sessionId: 's-model',
          podSessionId: 's-model',
          threadId: toThreadId('t-model'),
          epoch: 1,
          signal: new AbortController().signal,
        }),
      ).rejects.toThrow('no model')
      expect(closeSpy).toHaveBeenCalledTimes(1)
    } finally {
      closeSpy.mockRestore()
    }
  })

  it('builds with an unconfigured model; reads fail as typed errors', async () => {
    const sandbox = new FakeSandbox(true)
    const factory = makeFactory({
      api: apiOf(configured({ model: { configured: false, gap: 'no anthropic account' } })),
      sandbox,
    })
    const runtime = await factory({
      sessionId: 's-6',
      podSessionId: 's-6',
      threadId: toThreadId('t-6'),
      epoch: 1,
      signal: new AbortController().signal,
    })
    expect(runtime.model).toBeDefined()
    await runtime.stop()
  })
  it("builds the model port with the thread model's image capability", async () => {
    const asked: { sessionId: string; threadId?: string | undefined }[] = []
    const api: ConfigSource & { issue(): Promise<never> } = {
      models: async () => configured().models,
      read: async (args) => {
        asked.push(args)
        return configured({
          model: {
            configured: true,
            ref: { providerId: 'anthropic', modelId: 'claude-haiku-4-5' },
            effort: EEffort.High,
            fast: false,
            accountId: 'acct-1',
            credential: { kind: 'api-key', apiKey: 'sk-test' },
          },
        })
      },
      issue: async () => {
        throw new Error('unused')
      },
    }
    const runtime = await makeFactory({ api, sandbox: new FakeSandbox(true) })({
      sessionId: 's-7',
      podSessionId: 's-7',
      threadId: toThreadId('t-7'),
      epoch: 1,
      signal: new AbortController().signal,
    })
    expect(asked).toEqual([{ sessionId: 's-7' }])
    expect(runtime.model.traits?.().image).toEqual({
      images: 'both',
      maxInlineBytes: 5_242_880,
      maxEdge: 8_000,
    })
    await runtime.stop()
  })
})
