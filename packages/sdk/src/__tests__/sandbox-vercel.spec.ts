import { describe, expect, test } from 'bun:test'

import { SandboxGoneError } from '@dltech/atlas-pods/sandbox/agent-sandbox-provider'

import { createSandboxSession, memorySandboxStateStore } from '../sandbox/handle'
import {
  vercelSandbox,
  type VercelCommand,
  type VercelSandboxClient,
  type VercelSandboxInstance,
} from '../sandbox/vercel'

const commandOf = (output: string): VercelCommand => ({
  logs: async function* () {
    yield { stream: 'stdout' as const, data: output }
  },
  wait: async () => ({ exitCode: 0 }),
  kill: async () => undefined,
  writeStdin: async () => undefined,
  closeStdin: async () => undefined,
})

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

type Fake = {
  readonly client: VercelSandboxClient
  readonly calls: {
    create: number
    get: string[]
    stop: string[]
    written: string[]
  }
}

const fakeClient = (): Fake => {
  const calls = { create: 0, get: [] as string[], stop: [] as string[], written: [] as string[] }
  let created = 0
  const instance = (name: string): VercelSandboxInstance => ({
    name,
    runCommand: async (params) => commandOf(`ran ${params.args?.join(' ') ?? params.cmd}\n`),
    readFileToBuffer: async () => new TextEncoder().encode('file-bytes'),
    writeFiles: async (files) => {
      calls.written.push(...files.map((file) => file.path))
    },
    stop: async () => {
      calls.stop.push(name)
    },
  })
  return {
    calls,
    client: {
      create: async () => {
        created += 1
        calls.create += 1
        return instance(`sandbox-${created}`)
      },
      get: async (options) => {
        calls.get.push(options.name)
        if (created === 0) throw new Error('missing')
        return instance(options.name)
      },
    },
  }
}

describe('vercel sandbox', () => {
  test('starts a sandbox and runs a command through the process port', async () => {
    const fake = fakeClient()
    const sandbox = createSandboxSession({
      provider: vercelSandbox({ image: 'my-image', persistent: true, client: fake.client }),
      sessionId: 'v1',
    })

    const handle = (await sandbox.processes()).spawn({
      cmd: ['bash', '-lc', 'echo hi'],
      cwd: '/vercel/sandbox',
    })

    expect(await textOf(handle.stdout)).toBe('ran -lc echo hi\n')
    expect(await handle.exited).toBe(0)
    expect(fake.calls.create).toBe(1)
  })

  test('a file write goes through the sandbox', async () => {
    const fake = fakeClient()
    const sandbox = createSandboxSession({
      provider: vercelSandbox({ client: fake.client }),
      sessionId: 'v1',
    })

    await (await sandbox.files()).writeFile({
      path: '/vercel/sandbox/b.txt',
      content: 'b',
    })

    expect(fake.calls.written).toEqual(['/vercel/sandbox/b.txt'])
  })

  test('resumes a saved sandbox instead of creating another', async () => {
    const fake = fakeClient()
    const store = memorySandboxStateStore()
    const provider = vercelSandbox({ client: fake.client })
    const first = createSandboxSession({ provider, sessionId: 'v1', stateStore: store })
    await first.runtime()
    await first.end('completed')

    const second = createSandboxSession({ provider, sessionId: 'v1', stateStore: store })
    await second.runtime()

    expect(fake.calls.create).toBe(1)
    expect(fake.calls.get).toEqual(['sandbox-1'])
    expect(fake.calls.stop).toEqual(['sandbox-1'])
  })

  test('starts a new sandbox when resume finds nothing', async () => {
    const fake = fakeClient()
    const provider = vercelSandbox({
      client: {
        create: fake.client.create,
        get: async () => {
          throw new SandboxGoneError()
        },
      },
    })
    const store = memorySandboxStateStore()
    const first = createSandboxSession({ provider, sessionId: 'v1', stateStore: store })
    await first.runtime()

    const second = createSandboxSession({ provider, sessionId: 'v1', stateStore: store })
    await second.runtime()

    expect(fake.calls.create).toBe(2)
  })
})
