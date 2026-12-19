import type { Sandbox as VercelSandbox } from '@vercel/sandbox'

import type {
  VercelCommand,
  VercelSandboxClient,
  VercelSandboxCreateOptions,
  VercelSandboxInstance,
} from './types'

const adapt = (sandbox: VercelSandbox): VercelSandboxInstance => ({
  name: sandbox.name,
  runCommand: (params) =>
    sandbox.runCommand({
      cmd: params.cmd,
      ...(params.args === undefined ? {} : { args: [...params.args] }),
      ...(params.cwd === undefined ? {} : { cwd: params.cwd }),
      ...(params.env === undefined ? {} : { env: params.env }),
      ...(params.detached === true ? { detached: true as const } : {}),
      ...(params.stdin === undefined ? {} : { stdin: params.stdin }),
    }) as unknown as Promise<VercelCommand>,
  readFileToBuffer: (file, opts) => sandbox.readFileToBuffer(file, opts),
  writeFiles: (files, opts) =>
    sandbox.writeFiles(
      files.map((file) => ({ path: file.path, content: Buffer.from(file.content) })),
      opts,
    ),
  stop: async (opts) => {
    await sandbox.stop(opts)
  },
})

/** The real `@vercel/sandbox` client, imported only when the provider first needs it. */
export const defaultClient = async (): Promise<VercelSandboxClient> => {
  const { APIError, Sandbox } = await import('@vercel/sandbox')
  return {
    create: async (options: VercelSandboxCreateOptions) =>
      adapt(
        await Sandbox.create({
          ...(options.name === undefined ? {} : { name: options.name }),
          ...(options.image === undefined ? {} : { image: options.image }),
          ...(options.networkPolicy === undefined ? {} : { networkPolicy: options.networkPolicy }),
          ...(options.env === undefined ? {} : { env: options.env }),
          ...(options.ports === undefined ? {} : { ports: [...options.ports] }),
          ...(options.timeout === undefined ? {} : { timeout: options.timeout }),
          ...(options.persistent === undefined ? {} : { persistent: options.persistent }),
        }),
      ),
    get: async (options) => {
      try {
        return adapt(await Sandbox.get(options))
      } catch (error) {
        if (error instanceof APIError && error.response.status === 404) return null
        throw error
      }
    },
  }
}
