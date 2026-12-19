import { describe, expect, test } from 'bun:test'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { fileStore, createAgent } from '../index'
import { defineSandboxProvider } from '../sandbox/define'
import { createSandbox, memorySandboxStateStore } from '../sandbox/handle'
import { SandboxSessionGoneError } from '../sandbox/errors'
import type { SandboxConnection, SandboxProvider } from '../sandbox/types'
import { ScriptedModel } from '@dltech/atlas-agent/testing'

const streamOf = (text: string): ReadableStream<Uint8Array> =>
  new ReadableStream({
    start(controller) {
      if (text !== '') controller.enqueue(new TextEncoder().encode(text))
      controller.close()
    },
  })

const fakeConnection = (name: string): SandboxConnection => ({
  workspaceRoot: '/workspace',
  spawn: async () => ({
    stdout: streamOf(`${name}\n`),
    stderr: streamOf(''),
    wait: async () => ({ exitCode: 0 }),
    kill: async () => undefined,
  }),
  readFile: async () => null,
  writeFiles: async () => undefined,
  removePath: async () => undefined,
  stop: async () => undefined,
})

type FakeProvider = {
  provider: SandboxProvider
  readonly counts: {
    prepare: number
    start: number
    resume: number
    end: number
    idle: number
    lastEndReason: string | undefined
  }
}

const fakeProvider = (options?: { readonly gone?: boolean }): FakeProvider => {
  const counts = {
    prepare: 0,
    start: 0,
    resume: 0,
    end: 0,
    idle: 0,
    lastEndReason: undefined as string | undefined,
  }
  const provider = defineSandboxProvider({
    name: 'fake',
    environment: () => ({
      prepare: async () => {
        counts.prepare += 1
        return { template: 'one' }
      },
      start: async () => {
        counts.start += 1
        return { connection: fakeConnection('started'), state: { name: 'sandbox-1' } }
      },
      resume: async () => {
        counts.resume += 1
        if (options?.gone === true) throw new SandboxSessionGoneError()
        return fakeConnection('resumed')
      },
      onSessionEnd: async (_ctx, _state, end) => {
        counts.end += 1
        counts.lastEndReason = end.reason
      },
      onSessionIdle: async () => {
        counts.idle += 1
      },
    }),
  })
  return { provider, counts }
}

const textOf = async (stream: ReadableStream<Uint8Array>): Promise<string> => {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  let text = ''
  for (;;) {
    const next = await reader.read()
    if (next.done) break
    text += decoder.decode(next.value, { stream: true })
  }
  return text + decoder.decode()
}

describe('sandbox session', () => {
  test('prepares once, starts on first use and saves its state', async () => {
    const fake = fakeProvider()
    const sandbox = createSandbox({ provider: fake.provider, sessionId: 's1' })

    const first = await sandbox.connection()
    await sandbox.connection()

    expect(fake.counts.prepare).toBe(1)
    expect(fake.counts.start).toBe(1)
    expect(first.workspaceRoot).toBe('/workspace')
  })

  test('resumes from saved state instead of starting again', async () => {
    const fake = fakeProvider()
    const store = memorySandboxStateStore()
    const first = createSandbox({ provider: fake.provider, sessionId: 's1', stateStore: store })
    await first.connection()
    await first.end('completed')

    const second = createSandbox({ provider: fake.provider, sessionId: 's1', stateStore: store })
    const process = await (await second.connection()).spawn({
      command: 'echo',
      workingDirectory: '/workspace',
      env: {},
    })

    expect(fake.counts.start).toBe(1)
    expect(fake.counts.resume).toBe(1)
    expect(await textOf(process.stdout)).toBe('resumed\n')
    expect(fake.counts.lastEndReason).toBe('completed')
  })

  test('starts again when the sandbox is gone', async () => {
    const fake = fakeProvider({ gone: true })
    const store = memorySandboxStateStore()
    const first = createSandbox({ provider: fake.provider, sessionId: 's1', stateStore: store })
    await first.connection()

    const second = createSandbox({ provider: fake.provider, sessionId: 's1', stateStore: store })
    await second.connection()

    expect(fake.counts.resume).toBe(1)
    expect(fake.counts.start).toBe(2)
  })

  test('calls onSessionIdle and reconnects after it', async () => {
    const fake = fakeProvider()
    const store = memorySandboxStateStore()
    const sandbox = createSandbox({
      provider: fake.provider,
      sessionId: 's1',
      stateStore: store,
      idleTimeoutMs: 5,
    })
    await sandbox.connection()
    await new Promise((resolve) => setTimeout(resolve, 30))

    expect(fake.counts.idle).toBe(1)

    await sandbox.connection()
    expect(fake.counts.resume).toBe(1)
  })

  test('a second agent over the same file store resumes the sandbox', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'atlas-sdk-sandbox-'))
    const fake = fakeProvider()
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
    })
    await first.send('go')
    await first.stop()

    const second = createAgent({
      model: new ScriptedModel(script),
      store,
      threadId: 'thread-1',
      sandbox: fake.provider,
    })
    await second.send('again')

    expect(fake.counts.start).toBe(1)
    expect(fake.counts.resume).toBe(1)
    expect(fake.counts.end).toBe(1)
  })
})
