import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { isSandboxEnvironment } from './define'
import { remoteFiles } from './remote-files'
import type {
  SandboxConnection,
  SandboxEnvironment,
  SandboxFiles,
  SandboxHandle,
  SandboxJson,
  SandboxPrepareContext,
  SandboxProvider,
  SandboxProviderFiles,
  SandboxSessionContext,
  SandboxSessionEndReason,
  SandboxStateRecord,
  SandboxStateStore,
} from './types'
import { SandboxSessionGoneError } from './errors'

export type CreateSandboxOptions = {
  readonly provider: SandboxProvider | SandboxEnvironment
  /** The session id the provider derives its native sandbox name from. Defaults to the thread id. */
  readonly sessionId?: string | undefined
  readonly threadId?: string | undefined
  /** The host directory that relative project paths resolve from. */
  readonly workspaceDirectory?: string | undefined
  /** A host directory the provider may use for local state. */
  readonly storagePath?: string | undefined
  /** Where the provider's `state` is persisted. Defaults to memory. */
  readonly stateStore?: SandboxStateStore | undefined
  /** Overrides the provider's idle timeout. `false` never calls `onSessionIdle`. */
  readonly idleTimeoutMs?: number | false | undefined
  readonly files?: SandboxProviderFiles | undefined
  readonly log?: ((message: string) => void) | undefined
  readonly resolveProjectPath?: ((path: string) => string) | undefined
}

const EMPTY_FILES: SandboxProviderFiles = { workspace: [], skills: [] }

export const memorySandboxStateStore = (): SandboxStateStore => {
  let current: SandboxStateRecord | undefined
  return {
    load: async () => current,
    save: async (record) => {
      current = record
    },
    clear: async () => {
      current = undefined
    },
  }
}

const templateKeyOf = (args: {
  readonly identity: Record<string, unknown>
  readonly files: SandboxProviderFiles
}): string => {
  const hash = createHash('sha256')
  hash.update(JSON.stringify(args.identity))
  hash.update(JSON.stringify(args.files.workspace.map((file) => file.path)))
  hash.update(JSON.stringify(args.files.skills.map((file) => file.path)))
  return hash.digest('hex')
}

const prepareContextOf = (args: {
  readonly files: SandboxProviderFiles
  readonly storagePath: string
  readonly resolveProjectPath: (path: string) => string
  readonly log: (message: string) => void
}): SandboxPrepareContext => ({
  files: args.files,
  isEmpty: args.files.workspace.length === 0 && args.files.skills.length === 0,
  storagePath: args.storagePath,
  log: args.log,
  resolveProjectPath: args.resolveProjectPath,
  resourcesDirectory: async () => undefined,
  templateKey: (identity) => templateKeyOf({ identity, files: args.files }),
  populate: async (connection) => {
    if (args.files.workspace.length > 0) {
      await connection.writeFiles({ files: args.files.workspace })
    }
    if (args.files.skills.length > 0) {
      await connection.writeFiles({ files: args.files.skills })
    }
  },
})

const isGone = (error: unknown): boolean => error instanceof SandboxSessionGoneError

const clearTimer = (timer: ReturnType<typeof setTimeout> | undefined): void => {
  if (timer !== undefined) clearTimeout(timer)
}

const unref = (timer: ReturnType<typeof setTimeout>): void => {
  const handle = timer as unknown as { unref?: () => void }
  handle.unref?.()
}

/** Open one sandbox session: prepare once, start on first use, resume from the stored state. */
export const createSandbox = (options: CreateSandboxOptions): SandboxHandle => {
  const environment = isSandboxEnvironment(options.provider)
    ? options.provider
    : options.provider.environment()
  const protocol = environment.stateProtocolVersion
  const implementation = environment.implementation
  const store = options.stateStore ?? memorySandboxStateStore()
  const idleMs = options.idleTimeoutMs ?? environment.idleTimeoutMs
  const sessionId = options.sessionId ?? options.threadId ?? 'main'
  const projectRoot = resolve(options.workspaceDirectory ?? process.cwd())
  const storagePath = resolve(
    options.storagePath ?? join(tmpdir(), 'atlas-sandbox', encodeURIComponent(sessionId)),
  )
  const resolveProjectPath =
    options.resolveProjectPath ?? ((path: string): string => resolve(projectRoot, path))
  const ctx: SandboxSessionContext = {
    session: { id: sessionId },
    kind: 'session',
    storagePath,
    resolveProjectPath,
  }
  const log = options.log ?? ((): void => undefined)
  let state: SandboxJson | undefined
  let connection: SandboxConnection | undefined
  let opening: Promise<SandboxConnection> | undefined
  let preparing: Promise<SandboxJson> | undefined
  let files: SandboxFiles | undefined
  let timer: ReturnType<typeof setTimeout> | undefined

  const prepare = (): Promise<SandboxJson> => {
    preparing ??= implementation
      .prepare(
        prepareContextOf({
          files: options.files ?? EMPTY_FILES,
          storagePath,
          resolveProjectPath,
          log,
        }),
      )
      .then((value) => value)
    return preparing
  }

  const scheduleIdle = (): void => {
    clearTimer(timer)
    timer = undefined
    if (idleMs === false || implementation.onSessionIdle === undefined) return
    timer = setTimeout(() => {
      timer = undefined
      const current = state
      connection = undefined
      opening = undefined
      files = undefined
      void Promise.resolve(implementation.onSessionIdle?.(ctx, current ?? null, {})).catch(
        () => undefined,
      )
    }, idleMs)
    unref(timer)
  }

  const connect = async (): Promise<SandboxConnection> => {
    if (connection !== undefined) return connection
    if (opening !== undefined) return opening
    opening = (async () => {
      const preparedArtifact = await prepare()
      const persisted = await store.load()
      if (
        persisted !== undefined &&
        persisted.provider === environment.name &&
        persisted.protocol === protocol
      ) {
        try {
          const resumed = await implementation.resume(ctx, preparedArtifact, persisted.state)
          state = persisted.state
          connection = resumed
          scheduleIdle()
          return resumed
        } catch (error) {
          if (!isGone(error)) throw error
        }
      }
      const started = await implementation.start(ctx, undefined, preparedArtifact)
      if (environment.prepare !== undefined) await environment.prepare(started.connection)
      state = started.state
      connection = started.connection
      await store.save({
        provider: environment.name,
        protocol,
        artifact: preparedArtifact,
        state: started.state,
      })
      scheduleIdle()
      return started.connection
    })()
    try {
      return await opening
    } catch (error) {
      opening = undefined
      throw error
    }
  }

  const filesFor = async (): Promise<SandboxFiles> => {
    if (files !== undefined) return files
    const live = await connect()
    files = live.extensions?.files ?? remoteFiles(live)
    return files
  }

  const end = async (reason: SandboxSessionEndReason = 'completed'): Promise<void> => {
    clearTimer(timer)
    timer = undefined
    const live = connection
    connection = undefined
    opening = undefined
    files = undefined
    await implementation.onSessionEnd(ctx, state ?? null, { reason })
    if (live?.close !== undefined) await live.close()
    if (reason === 'deleted' && store.clear !== undefined) await store.clear()
  }

  return {
    providerName: environment.name,
    connection: connect,
    root: async () => {
      const live = await connect()
      return live.workspaceRoot ?? resolveProjectPath('.')
    },
    files: () => filesFor(),
    touch: () => {
      if (connection !== undefined) scheduleIdle()
    },
    end,
    close: () => end('completed'),
  }
}
