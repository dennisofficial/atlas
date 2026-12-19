import { describe, expect, test } from 'bun:test'

import type { NetworkPolicy } from '@vercel/sandbox'

import { createSandboxSession, memorySandboxStateStore } from '../sandbox/handle'
import {
  vercelSandbox,
  type VercelCommand,
  type VercelSandboxClient,
  type VercelSandboxInstance,
} from '../sandbox/vercel'

const commandOf = (
  output: string,
  result: { readonly exitCode: number; readonly error?: string } = { exitCode: 0 },
): VercelCommand => ({
  logs: async function* () {
    if (output !== '') yield { stream: 'stdout' as const, data: output }
    if (result.error !== undefined) yield { stream: 'stderr' as const, data: result.error }
  },
  wait: async () => ({ exitCode: result.exitCode }),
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

const fakeClient = (args: { readonly exitCode?: number; readonly error?: string } = {}): Fake => {
  const calls = { create: 0, get: [] as string[], stop: [] as string[], written: [] as string[] }
  let created = 0
  const instance = (name: string): VercelSandboxInstance => ({
    name,
    runCommand: async (params) =>
      commandOf(`ran ${params.args?.join(' ') ?? params.cmd}\n`, {
        exitCode: args.exitCode ?? 0,
        ...(args.error === undefined ? {} : { error: args.error }),
      }),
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
        if (created === 0) return null
        return instance(options.name)
      },
    },
  }
}

describe('vercel sandbox', () => {
  test('takes the @vercel/sandbox network policy type', () => {
    const networkPolicy: NetworkPolicy = { allow: ['api.example.com'] }

    expect(vercelSandbox({ networkPolicy }).name).toBe('vercel')
  })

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
      client: { create: fake.client.create, get: async () => null },
    })
    const store = memorySandboxStateStore()
    const first = createSandboxSession({ provider, sessionId: 'v1', stateStore: store })
    await first.runtime()

    const second = createSandboxSession({ provider, sessionId: 'v1', stateStore: store })
    await second.runtime()

    expect(fake.calls.create).toBe(2)
  })

  test('rethrows a get failure that is not a missing sandbox', async () => {
    const fake = fakeClient()
    const store = memorySandboxStateStore()
    const first = createSandboxSession({
      provider: vercelSandbox({ client: fake.client }),
      sessionId: 'v1',
      stateStore: store,
    })
    await first.runtime()
    await first.end('completed')

    const second = createSandboxSession({
      provider: vercelSandbox({
        client: {
          create: fake.client.create,
          get: async () => {
            throw new Error('the gateway timed out')
          },
        },
      }),
      sessionId: 'v1',
      stateStore: store,
    })

    await expect(second.runtime()).rejects.toThrow('the gateway timed out')
    expect(fake.calls.create).toBe(1)
  })

  test('a failed file mutation throws with the sandbox stderr', async () => {
    const fake = fakeClient({ exitCode: 1, error: 'permission denied' })
    const sandbox = createSandboxSession({
      provider: vercelSandbox({ client: fake.client }),
      sessionId: 'v1',
    })

    await expect((await sandbox.files()).mkdir({ path: '/vercel/sandbox/locked' })).rejects.toThrow(
      'permission denied',
    )
  })
})
