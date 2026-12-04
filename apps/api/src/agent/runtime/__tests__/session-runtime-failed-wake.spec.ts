import { EEffort, ESandboxWakeFailure } from '@dltech/atlas-core'
import { describe, expect, it } from 'bun:test'
import { toThreadId } from '@dltech/atlas-core'
import { ScriptedModel } from '@dltech/atlas-agent/testing'
import { SandboxUnavailableError, systemTimers, type HostTimers } from '@dltech/atlas-host'

import type { AgentHostConfig, ConfigSource } from '../../config/agent-host-config'
import {
  SandboxProvider,
  type DaemonEndpoint,
  type SandboxTarget,
  type PodResizeOutcome,
  type SandboxListing,
} from '@dltech/atlas-pods/sandbox/sandbox-provider'
import { EWakeFailure, EWakeStage, WakeFailedError } from '@dltech/atlas-pods/sandbox/wake-failure'
import { createSessionRuntimeFactory } from '../session-runtime-factory'
import { fakeModelSourceOf } from '../../testing/model-source'

const config: AgentHostConfig = {
  userId: 'user-1',
  projectId: 'proj-1',
  model: {
    configured: true,
    ref: { providerId: 'anthropic', modelId: 'claude-sonnet-4-5' },
    effort: EEffort.Medium,
    fast: false,
    accountId: 'acct-1',
    credential: { kind: 'api-key', apiKey: 'sk-test' },
  },
  models: fakeModelSourceOf({
    configured: true,
    ref: { providerId: 'anthropic', modelId: 'claude-sonnet-4-5' },
    effort: EEffort.Medium,
    fast: false,
    accountId: 'acct-1',
    credential: { kind: 'api-key', apiKey: 'sk-test' },
  }),
  classifier: { on: false, reason: 'no classifier model is set' },
  rotation: { autoRotateAtPercent: 85 },
  sandbox: {
    configured: true,
    credentials: {
      apiKey: 'test-key',
    },
  },
  workspace: { remoteUrl: null, baseBranch: null, additionalRepos: [], setupScript: '' },
  skills: [],
}

const source: ConfigSource & { issue(): Promise<never> } = {
  read: async () => config,
  models: async () => config.models,
  issue: async () => {
    throw new Error('unused')
  },
}

const FIRST_WAKE_FAILURE =
  'the sandbox did not finish waking within 5 minutes (agent37 instance inst-1)'

class FailsFirstWakeSandbox extends SandboxProvider {
  wakes = 0

  async wake(_args: { target: SandboxTarget; signal: AbortSignal }): Promise<DaemonEndpoint> {
    this.wakes += 1
    if (this.wakes === 1) throw new SandboxUnavailableError(FIRST_WAKE_FAILURE)
    return { url: `ws://127.0.0.1:1/${this.wakes}`, token: 't', sandboxName: 'n' }
  }

  async stop(): Promise<void> {}
  async keepAlive(): Promise<void> {}
  async resize(): Promise<PodResizeOutcome> {
    return 'restarted'
  }

  async delete(): Promise<void> {}

  async list(): Promise<readonly SandboxListing[]> {
    return []
  }
}

const timers: HostTimers = { now: () => Date.now(), ...systemTimers, random: () => 0 }

const build = (sandbox: SandboxProvider) =>
  createSessionRuntimeFactory({
    config: source,
    tokens: source,
    github: { read: async () => null },
    sandbox: sandbox,
    daemonSecret: 'secret-1',
    timers,
    modelFor: () => new ScriptedModel([{ text: 'done' }]),
  })

class WakeFailedSandbox extends SandboxProvider {
  async wake(_args: { target: SandboxTarget; signal: AbortSignal }): Promise<DaemonEndpoint> {
    throw new WakeFailedError({
      message: 'Agent37 could not start this sandbox (timeout on start)',
      report: {
        reason: EWakeFailure.Provider,
        stage: EWakeStage.Instance,
        instanceId: 'inst-1',
        elapsedMs: 1_600,
        retries: 0,
        lastStatus: undefined,
        lastCode: 'timeout',
        error: 'Agent37 could not start this sandbox (timeout on start)',
        sandboxReason: 'The operation timed out before the instance was ready',
      },
    })
  }

  async stop(): Promise<void> {}
  async keepAlive(): Promise<void> {}
  async resize(): Promise<PodResizeOutcome> {
    return 'restarted'
  }

  async delete(): Promise<void> {}

  async list(): Promise<readonly SandboxListing[]> {
    return []
  }
}

describe('a sandbox wake that failed', () => {
  it('wakes the sandbox again on the next prepare instead of replaying the failure', async () => {
    const sandbox = new FailsFirstWakeSandbox()
    const runtime = await build(sandbox)({
      sessionId: 's-failed-wake',
      podSessionId: 's-failed-wake',
      threadId: toThreadId('t-failed-wake'),
      epoch: 1,
      signal: new AbortController().signal,
    })
    const first = await runtime.prepare()
    expect(first).toEqual({ ok: false, reason: expect.stringContaining(FIRST_WAKE_FAILURE) })
    expect(runtime.workspaceGate?.settled).toBe('failed')
    expect(sandbox.wakes).toBe(1)

    const retry = runtime.prepare()
    expect(runtime.workspaceGate?.settled).toBe('pending')
    const second = await retry
    await runtime.stop()
    expect(sandbox.wakes).toBeGreaterThanOrEqual(2)
    expect(JSON.stringify(second)).not.toContain(FIRST_WAKE_FAILURE)
  }, 30_000)

  it("carries Agent37's verdict and its own message into the failed prepare", async () => {
    const runtime = await build(new WakeFailedSandbox())({
      sessionId: 's-wake-reason',
      podSessionId: 's-wake-reason',
      threadId: toThreadId('t-wake-reason'),
      epoch: 1,
      signal: new AbortController().signal,
    })

    const first = await runtime.prepare()
    await runtime.stop()

    expect(first).toMatchObject({
      ok: false,
      wakeFailure: {
        failure: ESandboxWakeFailure.Provider,
        sandboxReason: 'The operation timed out before the instance was ready',
      },
    })
  }, 30_000)
})
