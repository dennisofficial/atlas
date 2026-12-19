import { describe, expect, test } from 'bun:test'

import { bytesOf } from '../sandbox/host'
import { createSandbox, memorySandboxStateStore } from '../sandbox/handle'
import { SandboxSessionGoneError } from '../sandbox/errors'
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
    create: { name: string | undefined; persistent: boolean | undefined }[]
    get: string[]
    stop: string[]
    written: string[]
  }
}

const fakeClient = (options?: { readonly gone?: boolean }): Fake => {
  const calls = {
    create: [] as { name: string | undefined; persistent: boolean | undefined }[],
    get: [] as string[],
    stop: [] as string[],
    written: [] as string[],
  }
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
      create: async (options) => {
        created += 1
        calls.create.push({ name: options.name, persistent: options.persistent })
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
  test('starts a sandbox and runs a command over the connection', async () => {
    const fake = fakeClient()
    const sandbox = createSandbox({
      provider: vercelSandbox({ image: 'my-image', persistent: true, client: fake.client }),
      sessionId: 'v1',
    })

    const process = await (await sandbox.connection()).spawn({
      command: 'echo hi',
      workingDirectory: '/vercel/sandbox',
      env: {},
    })

    expect(await textOf(process.stdout)).toBe('ran -lc echo hi\n')
    expect(fake.calls.create).toEqual([{ name: undefined, persistent: true }])
  })

  test('readFile and writeFiles go through the sandbox', async () => {
    const fake = fakeClient()
    const sandbox = createSandbox({
      provider: vercelSandbox({ client: fake.client }),
      sessionId: 'v1',
    })
    const connection = await sandbox.connection()

    const bytes = await connection.readFile({ path: '/vercel/sandbox/a.txt' })
    await connection.writeFiles({
      files: [{ path: '/vercel/sandbox/b.txt', content: new TextEncoder().encode('b') }],
    })

    expect(new TextDecoder().decode((await bytesOf(bytes)) ?? new Uint8Array())).toBe('file-bytes')
    expect(fake.calls.written).toEqual(['/vercel/sandbox/b.txt'])
  })

  test('resumes a saved sandbox instead of creating another', async () => {
    const fake = fakeClient()
    const store = memorySandboxStateStore()
    const provider = vercelSandbox({ client: fake.client })
    const first = createSandbox({ provider, sessionId: 'v1', stateStore: store })
    await first.connection()
    await first.end('completed')

    const second = createSandbox({ provider, sessionId: 'v1', stateStore: store })
    await second.connection()

    expect(fake.calls.create.length).toBe(1)
    expect(fake.calls.get).toEqual(['sandbox-1'])
    expect(fake.calls.stop).toEqual(['sandbox-1'])
  })

  test('starts a new sandbox when resume finds nothing', async () => {
    const fake = fakeClient()
    const provider = vercelSandbox({
      client: {
        create: fake.client.create,
        get: async () => {
          throw new SandboxSessionGoneError()
        },
      },
    })
    const store = memorySandboxStateStore()
    const first = createSandbox({ provider, sessionId: 'v1', stateStore: store })
    await first.connection()

    const second = createSandbox({ provider, sessionId: 'v1', stateStore: store })
    await second.connection()

    expect(fake.calls.create.length).toBe(2)
  })
})
