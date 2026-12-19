import {
  ProcessPort,
  type ProcessHandle,
  type SpawnCommand,
  type ThreadId,
} from '@dltech/atlas-core'
import { AgentSandboxProvider } from '@dltech/atlas-pods/sandbox/agent-sandbox-provider'
import type {
  SandboxOpenOptions,
  SandboxRuntime,
  SandboxState,
  SandboxStopOptions,
} from '@dltech/atlas-pods/sandbox/agent-sandbox-provider'

import { EveFileSystemPort, quote } from './files'

export type EveProcess = {
  readonly stdout: ReadableStream<Uint8Array>
  readonly stderr: ReadableStream<Uint8Array>
  wait(): PromiseLike<{ readonly exitCode: number }>
  kill(): PromiseLike<void>
}

export type EveSession = {
  run(options: {
    readonly command: string
    readonly workingDirectory?: string | undefined
    readonly env?: Record<string, string> | undefined
    readonly signal?: AbortSignal | undefined
  }): PromiseLike<{ readonly exitCode: number; readonly stdout: string; readonly stderr: string }>
  spawn(options: {
    readonly command: string
    readonly workingDirectory?: string | undefined
    readonly env?: Record<string, string> | undefined
    readonly signal?: AbortSignal | undefined
  }): PromiseLike<EveProcess>
  readFile(options: {
    readonly path: string
    readonly signal?: AbortSignal | undefined
  }): PromiseLike<ReadableStream<Uint8Array> | null>
  readBinaryFile(options: {
    readonly path: string
    readonly signal?: AbortSignal | undefined
  }): PromiseLike<Uint8Array | null>
  writeFiles(options: {
    readonly files: readonly { readonly path: string; readonly content: Uint8Array }[]
  }): PromiseLike<void>
  readTextFile(options: { readonly path: string }): PromiseLike<string | null>
  writeTextFile(options: { readonly path: string; readonly content: string }): PromiseLike<void>
  removePath(options: {
    readonly path: string
    readonly force?: boolean | undefined
    readonly recursive?: boolean | undefined
  }): PromiseLike<void>
  resolvePath(path: string): string
  stop(): PromiseLike<void>
  delete?(): PromiseLike<void>
}

export type EveEnvironment = {
  open(...args: never[]): PromiseLike<EveSession>
}

/** The shape `defineSandboxProvider` returns in eve. */
export type EveSandboxProvider = {
  readonly name: string
  readonly stateProtocolVersion?: number | undefined
  environment(options?: never): EveEnvironment
}

class EveProcessPort extends ProcessPort {
  constructor(private readonly session: EveSession) {
    super()
  }

  spawn(args: SpawnCommand): ProcessHandle {
    const [head, ...rest] = args.cmd
    const command = [head ?? 'bash', ...rest].map(quote).join(' ')
    let process: EveProcess | undefined
    const started = Promise.resolve(
      this.session.spawn({
        command,
        workingDirectory: args.cwd,
        ...(args.env === undefined
          ? {}
          : {
              env: Object.fromEntries(
                Object.entries(args.env).filter(
                  (entry): entry is [string, string] => entry[1] !== undefined,
                ),
              ),
            }),
      }),
    )
    const stdout = new ReadableStream<Uint8Array>({
      start(controller) {
        void started
          .then((value) => {
            process = value
            return value.stdout.pipeTo(
              new WritableStream({ write: (chunk) => controller.enqueue(chunk) }),
            )
          })
          .then(() => controller.close())
          .catch((error: unknown) => controller.error(error))
      },
    })
    const stderr = new ReadableStream<Uint8Array>({
      start(controller) {
        void started
          .then((value) =>
            value.stderr.pipeTo(
              new WritableStream({ write: (chunk) => controller.enqueue(chunk) }),
            ),
          )
          .then(() => controller.close())
          .catch((error: unknown) => controller.error(error))
      },
    })
    return {
      stdout,
      stderr,
      exited: started.then((value) => value.wait()).then((result) => result.exitCode),
      terminate: () => {
        void process?.kill()
      },
    }
  }

  which(args: { command: string; threadId?: ThreadId | undefined }): string | null {
    return args.command
  }
}

class EveSandbox extends AgentSandboxProvider {
  readonly name: string
  private readonly live = new Map<string, EveSession>()

  constructor(private readonly provider: EveSandboxProvider) {
    super()
    this.name = provider.name
  }

  private async open(args: SandboxOpenOptions): Promise<SandboxRuntime> {
    const session = await this.provider.environment().open()
    this.live.set(args.sessionId, session)
    const root = session.resolvePath('.')
    return {
      sessionId: args.sessionId,
      workspaceRoot: root,
      files: new EveFileSystemPort(session, root),
      processes: new EveProcessPort(session),
    }
  }

  async start(args: SandboxOpenOptions): Promise<{
    readonly runtime: SandboxRuntime
    readonly state: SandboxState
  }> {
    return { runtime: await this.open(args), state: { sessionId: args.sessionId } }
  }

  async resume(
    args: SandboxOpenOptions & { readonly state: SandboxState },
  ): Promise<SandboxRuntime> {
    return this.open(args)
  }

  override async stop(args: SandboxStopOptions): Promise<void> {
    const session = this.live.get(args.sessionId)
    if (session === undefined) return
    this.live.delete(args.sessionId)
    await session.stop()
  }

  override async delete(args: SandboxStopOptions): Promise<void> {
    const session = this.live.get(args.sessionId)
    if (session === undefined) return
    this.live.delete(args.sessionId)
    if (session.delete !== undefined) await session.delete()
    else await session.stop()
  }
}

/** Wrap an eve `defineSandboxProvider` provider so the SDK runs it on its own ports. */
export const fromEveSandbox = (provider: EveSandboxProvider): AgentSandboxProvider =>
  new EveSandbox(provider)
