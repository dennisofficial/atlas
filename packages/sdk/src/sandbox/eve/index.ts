import { AgentSandboxProvider } from '@dltech/atlas-pods/sandbox/agent-sandbox-provider'
import type {
  SandboxOpenOptions,
  SandboxRuntime,
  SandboxState,
  SandboxStopOptions,
} from '@dltech/atlas-pods/sandbox/agent-sandbox-provider'

import { SandboxGoneError } from '../types'
import { EveFileSystemPort } from './files'
import { EveProcessPort } from './processes'
import { prepareContextOf, runtimeOf, sessionContextOf } from './runtime'
import type {
  EveProviderRuntime,
  EveSandboxConnection,
  EveSandboxEnvironment,
  EveSandboxJson,
  EveSandboxOptions,
} from './types'

export type { EveSandboxEnvironment, EveSandboxOptions } from './types'

type EveState = {
  readonly artifact: EveSandboxJson
  readonly session: EveSandboxJson
  readonly eveProtocol: number
  readonly storagePath: string
  readonly projectRoot: string
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  value !== null && typeof value === 'object'

const stateOf = (value: SandboxState | undefined): EveState | undefined => {
  if (!isRecord(value)) return undefined
  if (typeof value['eveProtocol'] !== 'number') return undefined
  if (typeof value['storagePath'] !== 'string') return undefined
  if (typeof value['projectRoot'] !== 'string') return undefined
  return value as EveState
}

/** eve matches this class by name too, for a provider that bundles its own copy; see eve's SandboxSessionGoneError.is. */
const isGone = (error: unknown): boolean =>
  error instanceof Error && error.name === 'SandboxSessionGoneError'

class EveSandbox extends AgentSandboxProvider {
  readonly name: string
  override readonly stateProtocolVersion = 1
  private readonly runtime: EveProviderRuntime
  private readonly live = new Map<string, EveSandboxConnection>()

  constructor(
    environment: EveSandboxEnvironment,
    private readonly options: EveSandboxOptions,
  ) {
    super()
    this.runtime = runtimeOf(environment)
    this.name = this.runtime.providerName
  }

  private runtimeOf(connection: EveSandboxConnection, args: SandboxOpenOptions): SandboxRuntime {
    const root = connection.workspaceRoot ?? this.options.workspaceRoot ?? args.workspaceRoot
    this.live.set(args.sessionId, connection)
    return {
      sessionId: args.sessionId,
      workspaceRoot: root,
      files: new EveFileSystemPort(connection, root),
      processes: new EveProcessPort(connection),
    }
  }

  async start(args: SandboxOpenOptions): Promise<{
    readonly runtime: SandboxRuntime
    readonly state: SandboxState
  }> {
    const context = sessionContextOf({
      sessionId: args.sessionId,
      storagePath: args.storagePath,
      projectRoot: args.workspaceRoot,
    })
    const artifact =
      this.options.artifact ??
      (await this.runtime.implementation.prepare(
        prepareContextOf({ storagePath: args.storagePath, projectRoot: args.workspaceRoot }),
      ))
    const started = await this.runtime.implementation.start(
      context,
      this.options.openOptions,
      artifact,
    )
    const state: EveState = {
      artifact,
      session: started.state,
      eveProtocol: this.runtime.stateProtocolVersion,
      storagePath: args.storagePath,
      projectRoot: args.workspaceRoot,
    }
    return { runtime: this.runtimeOf(started.connection, args), state }
  }

  async resume(
    args: SandboxOpenOptions & { readonly state: SandboxState },
  ): Promise<SandboxRuntime> {
    const saved = stateOf(args.state)
    if (saved === undefined || saved.eveProtocol !== this.runtime.stateProtocolVersion) {
      throw new SandboxGoneError('The eve sandbox state was recorded by another provider version')
    }
    const context = sessionContextOf({
      sessionId: args.sessionId,
      storagePath: saved.storagePath,
      projectRoot: saved.projectRoot,
    })
    try {
      const connection = await this.runtime.implementation.resume(
        context,
        saved.artifact,
        saved.session,
      )
      return this.runtimeOf(connection, args)
    } catch (error) {
      if (isGone(error)) throw new SandboxGoneError(error instanceof Error ? error.message : '')
      throw error
    }
  }

  private async release(args: SandboxStopOptions, reason: 'idle' | 'deleted'): Promise<void> {
    const connection = this.live.get(args.sessionId)
    this.live.delete(args.sessionId)
    const saved = stateOf(args.state)
    if (saved === undefined) {
      await connection?.close?.()
      return
    }
    const context = sessionContextOf({
      sessionId: args.sessionId,
      storagePath: saved.storagePath,
      projectRoot: saved.projectRoot,
    })
    try {
      if (reason === 'deleted') {
        await this.runtime.implementation.onSessionEnd(context, saved.session, {
          reason: 'deleted',
        })
      } else if (this.runtime.implementation.onSessionIdle !== undefined) {
        await this.runtime.implementation.onSessionIdle(context, saved.session, {})
      } else {
        await connection?.stop()
      }
    } finally {
      await connection?.close?.()
    }
  }

  override async stop(args: SandboxStopOptions): Promise<void> {
    await this.release(args, 'idle')
  }

  override async idle(args: SandboxStopOptions): Promise<void> {
    await this.release(args, 'idle')
  }

  override async delete(args: SandboxStopOptions): Promise<void> {
    await this.release(args, 'deleted')
  }
}

/**
 * Run an eve sandbox provider under the SDK, through eve's own `prepare`, `start`, `resume` and
 * `onSessionEnd` lifecycle. Pass the value `provider.environment(options)` returns.
 */
export const fromEveSandbox = (
  environment: EveSandboxEnvironment,
  options: EveSandboxOptions = {},
): AgentSandboxProvider => new EveSandbox(environment, options)
