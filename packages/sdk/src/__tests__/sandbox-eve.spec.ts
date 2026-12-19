import { describe, expect, test } from 'bun:test'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { HostSandbox } from 'eve/sandbox/host'
import {
  defineSandboxProvider,
  SandboxSessionGoneError,
  type SandboxConnection,
} from 'eve/sandbox/provider'

import { bashTool } from '../prebuilt/bash'
import { fileTools } from '../prebuilt/file-tools'
import { createSandboxSession, memorySandboxStateStore } from '../sandbox/handle'
import { fromEveSandbox, type EveSandboxEnvironment } from '../sandbox/eve'

const run = (tool: unknown, input: unknown): Promise<unknown> => {
  const execute = (tool as { execute?: (input: unknown, options: unknown) => Promise<unknown> })
    .execute
  if (execute === undefined) throw new Error('tool has no execute')
  return execute(input, { toolCallId: 't', messages: [], context: undefined })
}

const workspace = async (): Promise<string> => mkdtemp(join(tmpdir(), 'atlas-sdk-eve-'))

const fakeConnection = (root: string): SandboxConnection => ({
  workspaceRoot: root,
  spawn: async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.close()
      },
    })
    return {
      stdout: stream,
      stderr: stream,
      wait: async () => ({ exitCode: 0 }),
      kill: async () => undefined,
    }
  },
  readFile: async () => null,
  writeFiles: async () => undefined,
  removePath: async () => undefined,
  stop: async () => undefined,
})

type Counts = {
  start: number
  resume: number
  idle: number
  end: string[]
}

const recordingProvider = (counts: Counts) =>
  defineSandboxProvider({
    name: 'recording',
    environment: () => ({
      prepare: async () => ({ version: 1 }),
      start: async () => {
        counts.start += 1
        return { connection: fakeConnection(process.cwd()), state: { version: 1 } }
      },
      resume: async () => {
        counts.resume += 1
        throw new SandboxSessionGoneError('the recording sandbox is gone')
      },
      onSessionEnd: async (_context, _state, options) => {
        counts.end.push(options.reason)
      },
      onSessionIdle: async () => {
        counts.idle += 1
      },
    }),
  })

const countsOf = (): Counts => ({ start: 0, resume: 0, idle: 0, end: [] })

describe('eve sandbox', () => {
  test.skipIf(process.platform === 'win32')(
    'runs commands and files through eve HostSandbox',
    async () => {
      const root = await workspace()
      const sandbox = createSandboxSession({
        provider: fromEveSandbox(HostSandbox.environment({ cwd: root })),
        sessionId: 'eve',
        workspaceDirectory: root,
      })

      const output = String(await run(bashTool({ sandbox }).bash, { command: 'pwd; echo hello' }))
      expect(output).toContain(root)
      expect(output).toContain('hello')

      const tools = fileTools({ sandbox })
      await run(tools['write'], { path: join(root, 'note.txt'), content: 'written' })
      expect(await readFile(join(root, 'note.txt'), 'utf8')).toBe('written')
      expect(String(await run(tools['read'], { path: join(root, 'note.txt') }))).toContain(
        'written',
      )
    },
  )

  test.skipIf(process.platform === 'win32')('resumes the recorded eve state', async () => {
    const root = await workspace()
    const store = memorySandboxStateStore()
    const provider = fromEveSandbox(HostSandbox.environment({ cwd: root }))
    const first = createSandboxSession({ provider, sessionId: 'eve', stateStore: store })
    await writeFile(join(root, 'kept.txt'), 'kept', 'utf8')

    expect(await first.root()).toBe(root)
    await first.end('completed')

    const second = createSandboxSession({
      provider,
      sessionId: 'eve',
      stateStore: store,
      workspaceDirectory: await workspace(),
    })

    expect(await second.root()).toBe(root)
    const output = String(
      await run(bashTool({ sandbox: second }).bash, { command: 'cat kept.txt' }),
    )
    expect(output).toContain('kept')
  })

  test('starts again when eve says the sandbox is gone', async () => {
    const counts = countsOf()
    const provider = fromEveSandbox(recordingProvider(counts).environment())
    const store = memorySandboxStateStore()
    const first = createSandboxSession({ provider, sessionId: 'e1', stateStore: store })
    await first.runtime()

    const second = createSandboxSession({ provider, sessionId: 'e1', stateStore: store })
    await second.runtime()

    expect(counts.start).toBe(2)
    expect(counts.resume).toBe(1)
  })

  test('ends the session through eve instead of opening it again', async () => {
    const counts = countsOf()
    const sandbox = createSandboxSession({
      provider: fromEveSandbox(recordingProvider(counts).environment()),
      sessionId: 'e1',
    })
    await sandbox.runtime()
    await sandbox.end('completed')
    await sandbox.end('deleted')

    expect(counts.idle).toBe(1)
    expect(counts.end).toEqual(['deleted'])
  })

  test('needs the value environment() returns', () => {
    const notAnEnvironment: EveSandboxEnvironment = {
      provider: 'host',
      open: async () => undefined,
    }

    expect(() => fromEveSandbox(notAnEnvironment)).toThrow('environment')
  })
})
