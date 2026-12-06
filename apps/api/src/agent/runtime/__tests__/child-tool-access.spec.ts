import { describe, expect, it } from 'bun:test'

import {
  EEffort,
  PLAN_TOOL_NAME,
  ROTATE_CONTEXT_TOOL_NAME,
  toThreadId,
  type PodShape,
} from '@dltech/atlas-core'
import { systemTimers, type HostTimers } from '@dltech/atlas-host'
import {
  SandboxProvider,
  type DaemonEndpoint,
  type PodResizeOutcome,
  type SandboxCredentials,
  type SandboxListing,
  type SandboxTarget,
} from '@dltech/atlas-pods/sandbox/sandbox-provider'

import { ADVISOR_TOOL_NAME } from '../../agent-tools/advisor-tool'
import {
  fakeCloudConfig,
  fakePersonalConfig,
} from '../../agent-tools/__tests__/support-cloud-config'
import type { AgentHostConfig, ConfigSource } from '../../config/agent-host-config'
import type { CloudConfigStore } from '../../config/cloud-config-store'
import { fakeModelSourceOf } from '../../testing/model-source'
import { createSessionRuntimeFactory } from '../session-runtime-factory'

const CONFIGURED_MODEL = {
  configured: true as const,
  ref: { providerId: 'anthropic', modelId: 'claude-sonnet-4-6' },
  effort: EEffort.Medium,
  fast: false,
  accountId: 'acct-1',
  credential: { kind: 'api-key' as const, apiKey: 'sk-test' },
}

const configOf = (): AgentHostConfig => ({
  userId: 'user-1',
  projectId: 'proj-1',
  model: CONFIGURED_MODEL,
  models: fakeModelSourceOf(CONFIGURED_MODEL),
  classifier: { on: false, reason: 'no classifier model is set' },
  rotation: { autoRotateAtPercent: 85 },
  sandbox: { configured: true, credentials: { apiKey: 'test-key' } },
  workspace: { remoteUrl: null, baseBranch: null, additionalRepos: [], setupScript: '' },
  skills: [],
})

class SleepingSandbox extends SandboxProvider {
  wake(_args: {
    target: SandboxTarget
    signal: AbortSignal
    vcpus?: number | undefined
    memoryGb?: number | undefined
  }): Promise<DaemonEndpoint> {
    return new Promise(() => {})
  }

  async stop(_args: { target: SandboxTarget }): Promise<void> {}

  async keepAlive(_args: { target: SandboxTarget; until: number }): Promise<void> {}

  async resize(_args: { target: SandboxTarget; shape: PodShape }): Promise<PodResizeOutcome> {
    return 'restarted'
  }

  async delete(_args: { target: SandboxTarget }): Promise<void> {}

  async list(_args: { credentials: SandboxCredentials }): Promise<readonly SandboxListing[]> {
    return []
  }
}

const configStoreOf = (): CloudConfigStore => {
  const project = fakeCloudConfig().client
  const personal = fakePersonalConfig().client
  return {
    forProject: () => project,
    forGroupOfProject: () => personal,
    forPersonal: () => personal,
  }
}

const timers: HostTimers = { now: () => Date.now(), ...systemTimers }

const runtimeOf = async () => {
  const config: AgentHostConfig = configOf()
  const source: ConfigSource & { issue(): Promise<never> } = {
    read: async () => config,
    models: async () => config.models,
    issue: async () => {
      throw new Error('unused')
    },
  }
  const factory = createSessionRuntimeFactory({
    config: source,
    tokens: source,
    github: { read: async () => null },
    sandbox: new SleepingSandbox(),
    daemonSecret: 'secret-1',
    timers,
    configWrites: configStoreOf(),
  })
  return await factory({
    sessionId: 's-child-tools',
    podSessionId: 's-child-tools',
    threadId: toThreadId('t-child-tools'),
    epoch: 1,
    signal: new AbortController().signal,
  })
}

describe('the tools a child agent inherits', () => {
  it('keeps cloud_config and mcp-edit on its registry', async () => {
    const runtime = await runtimeOf()

    expect(runtime.tools.find('cloud_config')).toBeDefined()
    expect(runtime.tools.find('mcp-edit')).toBeDefined()
    await runtime.stop()
  })

  it('denies a child the plan tool and the advisor', async () => {
    const runtime = await runtimeOf()

    expect(runtime.childDeny).toEqual([PLAN_TOOL_NAME, ADVISOR_TOOL_NAME])
    await runtime.stop()
  })

  it('declares the advisor to the main thread and not to a child', async () => {
    const runtime = await runtimeOf()
    const denied = new Set(runtime.childDeny)
    const mainTools = runtime.tools.declarations().map((declaration) => declaration.name)
    const childTools = mainTools.filter((name) => !denied.has(name))

    expect(mainTools).toContain(ADVISOR_TOOL_NAME)
    expect(childTools).not.toContain(ADVISOR_TOOL_NAME)
    await runtime.stop()
  })

  it('keeps rotate_context for the main thread and every child', async () => {
    const runtime = await runtimeOf()

    expect(runtime.tools.find(ROTATE_CONTEXT_TOOL_NAME)).toBeDefined()
    expect(runtime.childDeny).not.toContain(ROTATE_CONTEXT_TOOL_NAME)
    expect(runtime.daemonTools.has(ROTATE_CONTEXT_TOOL_NAME)).toBe(false)
    await runtime.stop()
  })
})
