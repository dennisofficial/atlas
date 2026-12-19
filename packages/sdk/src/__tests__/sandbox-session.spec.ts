import { describe, expect, test } from 'bun:test'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  AgentSandboxProvider,
  SandboxGoneError,
} from '@dltech/atlas-pods/sandbox/agent-sandbox-provider'
import type {
  SandboxOpenOptions,
  SandboxRuntime,
  SandboxState,
} from '@dltech/atlas-pods/sandbox/agent-sandbox-provider'
import { ScriptedModel } from '@dltech/atlas-agent/testing'

import { createAgent, fileStore } from '../index'
import { createSandboxSession, memorySandboxStateStore } from '../sandbox/handle'
import { LocalFileSystemPort } from '../sandbox/ports/local-files'
import { LocalProcessPort } from '../sandbox/ports/local-process'

const runtimeOf = (root: string): SandboxRuntime => ({
  sessionId: 'fake',
  workspaceRoot: root,
  files: new LocalFileSystemPort(),
  processes: new LocalProcessPort(),
})

type Fake = {
  readonly provider: AgentSandboxProvider
  readonly counts: {
    start: number
    resume: number
    stop: number
    idle: number
    lastStopReason: string | undefined
  }
}

const fakeProvider = (args: { readonly root: string; readonly gone?: boolean }): Fake => {
  const counts = {
    start: 0,
    resume: 0,
    stop: 0,
    idle: 0,
    lastStopReason: undefined as string | undefined,
  }
  class FakeSandbox extends AgentSandboxProvider {
    readonly name = 'fake'

    async start(_args: SandboxOpenOptions): Promise<{
      readonly runtime: SandboxRuntime
      readonly state: SandboxState
    }> {
      counts.start += 1
      return { runtime: runtimeOf(args.root), state: { root: args.root } }
    }

    async resume(
      open: SandboxOpenOptions & { readonly state: SandboxState },
    ): Promise<SandboxRuntime> {
      counts.resume += 1
      if (args.gone === true) throw new SandboxGoneError()
      return runtimeOf(String(open.state.root ?? args.root))
    }

    async stop(): Promise<void> {
      counts.stop += 1
      counts.lastStopReason = 'stopped'
    }

    override async idle(): Promise<void> {
      counts.idle += 1
    }
  }
  return { provider: new FakeSandbox(), counts }
}

describe('sandbox session', () => {
  test('starts on first use and saves its state', async () => {
    const root = await mkdtemp(join(tmpdir(), 'atlas-sdk-sandbox-'))
    const fake = fakeProvider({ root })
    const sandbox = createSandboxSession({ provider: fake.provider, sessionId: 's1' })

    const first = await sandbox.runtime()
    await sandbox.runtime()

    expect(fake.counts.start).toBe(1)
    expect(first.workspaceRoot).toBe(root)
  })

  test('resumes from saved state instead of starting again', async () => {
    const root = await mkdtemp(join(tmpdir(), 'atlas-sdk-sandbox-'))
    const fake = fakeProvider({ root })
    const store = memorySandboxStateStore()
    const first = createSandboxSession({
      provider: fake.provider,
      sessionId: 's1',
      stateStore: store,
    })
    await first.runtime()
    await first.end('completed')

    const second = createSandboxSession({
      provider: fake.provider,
      sessionId: 's1',
      stateStore: store,
    })
    await second.runtime()

    expect(fake.counts.start).toBe(1)
    expect(fake.counts.resume).toBe(1)
    expect(fake.counts.stop).toBe(1)
  })

  test('starts again when the sandbox is gone', async () => {
    const root = await mkdtemp(join(tmpdir(), 'atlas-sdk-sandbox-'))
    const fake = fakeProvider({ root, gone: true })
    const store = memorySandboxStateStore()
    const first = createSandboxSession({
      provider: fake.provider,
      sessionId: 's1',
      stateStore: store,
    })
    await first.runtime()

    const second = createSandboxSession({
      provider: fake.provider,
      sessionId: 's1',
      stateStore: store,
    })
    await second.runtime()

    expect(fake.counts.resume).toBe(1)
    expect(fake.counts.start).toBe(2)
  })

  test('calls idle and reconnects after it', async () => {
    const root = await mkdtemp(join(tmpdir(), 'atlas-sdk-sandbox-'))
    const fake = fakeProvider({ root })
    const store = memorySandboxStateStore()
    const sandbox = createSandboxSession({
      provider: fake.provider,
      sessionId: 's1',
      stateStore: store,
      idleTimeoutMs: 5,
    })
    await sandbox.runtime()
    await new Promise((resolve) => setTimeout(resolve, 30))

    expect(fake.counts.idle).toBe(1)

    await sandbox.runtime()
    expect(fake.counts.resume).toBe(1)
  })

  test('a second agent over the same file store resumes the sandbox', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'atlas-sdk-sandbox-'))
    const root = await mkdtemp(join(tmpdir(), 'atlas-sdk-workspace-'))
    const fake = fakeProvider({ root })
    const store = fileStore(directory)
    const script = [
      { calls: [{ callId: 'c1', name: 'bash', input: { command: 'echo hi' } }] },
      { text: 'done' },
    ]

    const first = createAgent({
      model: new ScriptedModel(script),
      store,
      threadId: 'thread-1',
      sandbox: fake.provider,
      cwd: root,
    })
    await first.send('go')
    await first.stop()

    const second = createAgent({
      model: new ScriptedModel(script),
      store,
      threadId: 'thread-1',
      sandbox: fake.provider,
      cwd: root,
    })
    await second.send('again')

    expect(fake.counts.start).toBe(1)
    expect(fake.counts.resume).toBe(1)
    expect(fake.counts.stop).toBe(1)
  })
})
