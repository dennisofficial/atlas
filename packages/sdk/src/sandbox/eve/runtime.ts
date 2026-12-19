import { createHash } from 'node:crypto'
import { resolve } from 'node:path'

import type {
  EvePrepareContext,
  EveProviderRuntime,
  EveSandboxEnvironment,
  EveSessionContext,
} from './types'

const RUNTIME_SYMBOL = Symbol.for('eve.sandbox-provider-runtime')

const fieldOf = (value: object, key: string): unknown => Reflect.get(value, key)

/** Reads eve's provider runtime from an environment, which is the only handle it exposes. */
export const runtimeOf = (environment: EveSandboxEnvironment): EveProviderRuntime => {
  const value: unknown = Reflect.get(environment, RUNTIME_SYMBOL)
  if (value === null || typeof value !== 'object') {
    throw new Error(
      'fromEveSandbox needs an eve sandbox environment. Pass the value `provider.environment(options)` returns.',
    )
  }
  const implementation: unknown = fieldOf(value, 'implementation')
  if (
    implementation === null ||
    typeof implementation !== 'object' ||
    typeof fieldOf(implementation, 'start') !== 'function' ||
    typeof fieldOf(implementation, 'resume') !== 'function'
  ) {
    throw new Error(
      'The eve value has no sandbox lifecycle. Pass the value `provider.environment(options)` returns.',
    )
  }
  if (typeof fieldOf(value, 'providerName') !== 'string') {
    throw new Error('The eve sandbox environment does not name its provider.')
  }
  return value as EveProviderRuntime
}

export const sessionContextOf = (args: {
  readonly sessionId: string
  readonly storagePath: string
  readonly projectRoot: string
}): EveSessionContext => ({
  session: {
    id: args.sessionId,
    auth: { current: null, initiator: null },
    turn: { id: `${args.sessionId}:sdk`, sequence: 0 },
  },
  kind: 'session',
  storagePath: args.storagePath,
  resolveProjectPath: (path) => resolve(args.projectRoot, path),
})

const hashIdentity = (identity: object): string =>
  createHash('sha256')
    .update(
      JSON.stringify(identity, (_key, value: unknown) =>
        typeof value === 'function' ? String(value) : value,
      ),
    )
    .digest('hex')

export const prepareContextOf = (args: {
  readonly storagePath: string
  readonly projectRoot: string
}): EvePrepareContext => ({
  files: {
    list: async () => [],
    read: async () => new Uint8Array(),
    readText: async () => '',
  },
  isEmpty: true,
  storagePath: args.storagePath,
  log: () => undefined,
  populate: async () => {
    throw new Error(
      'The SDK has no authored eve sandbox files to seed. Pass the artifact your eve build produced as `artifact`.',
    )
  },
  resolveProjectPath: (path) => resolve(args.projectRoot, path),
  resourcesDirectory: async () => undefined,
  templateKey: (identity) => hashIdentity(identity),
})
