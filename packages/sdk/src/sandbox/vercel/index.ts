import { AgentSandboxProvider } from '@dltech/atlas-pods/sandbox/agent-sandbox-provider'
import type {
  SandboxOpenOptions,
  SandboxRuntime,
  SandboxState,
  SandboxStopOptions,
} from '@dltech/atlas-pods/sandbox/agent-sandbox-provider'

import { SandboxGoneError } from '../types'
import { defaultClient } from './client'
import { vercelPorts } from './ports'
import type { VercelSandboxClient, VercelSandboxInstance, VercelSandboxOptions } from './types'

export type {
  VercelCommand,
  VercelNetworkPolicy,
  VercelSandboxClient,
  VercelSandboxCreateOptions,
  VercelSandboxInstance,
  VercelSandboxOptions,
} from './types'

const WORKSPACE_ROOT = '/vercel/sandbox'

type VercelState = { readonly name?: string }

const stateOf = (value: SandboxState | undefined): VercelState => (value ?? {}) as VercelState

class VercelSandbox extends AgentSandboxProvider {
  readonly name = 'vercel'
  private readonly live = new Map<string, VercelSandboxInstance>()

  constructor(private readonly options: VercelSandboxOptions) {
    super()
  }

  private async client(): Promise<VercelSandboxClient> {
    return this.options.client ?? (await defaultClient())
  }

  private runtimeOf(sandbox: VercelSandboxInstance, args: SandboxOpenOptions): SandboxRuntime {
    this.live.set(sandbox.name, sandbox)
    const root = this.options.workspaceRoot ?? WORKSPACE_ROOT
    return { sessionId: args.sessionId, workspaceRoot: root, ...vercelPorts({ sandbox, root }) }
  }

  async start(args: SandboxOpenOptions): Promise<{
    readonly runtime: SandboxRuntime
    readonly state: SandboxState
  }> {
    const sandbox = await (await this.client()).create({
      ...(this.options.image === undefined ? {} : { image: this.options.image }),
      ...(this.options.networkPolicy === undefined
        ? {}
        : { networkPolicy: this.options.networkPolicy }),
      ...(this.options.env === undefined ? {} : { env: this.options.env }),
      ...(this.options.ports === undefined ? {} : { ports: [...this.options.ports] }),
      ...(this.options.timeout === undefined ? {} : { timeout: this.options.timeout }),
      persistent: this.options.persistent ?? true,
    })
    return {
      runtime: this.runtimeOf(sandbox, args),
      state: { name: sandbox.name },
    }
  }

  async resume(
    args: SandboxOpenOptions & { readonly state: SandboxState },
  ): Promise<SandboxRuntime> {
    const saved = stateOf(args.state)
    if (saved.name === undefined) throw new SandboxGoneError('The Vercel sandbox has no name')
    try {
      const sandbox = await (await this.client()).get({ name: saved.name, resume: true })
      return this.runtimeOf(sandbox, args)
    } catch {
      throw new SandboxGoneError(`The sandbox ${saved.name} no longer exists`)
    }
  }

  private async stopOf(args: SandboxStopOptions): Promise<void> {
    const saved = stateOf(args.state)
    const sandbox = saved.name === undefined ? undefined : this.live.get(saved.name)
    if (saved.name === undefined || sandbox === undefined) return
    this.live.delete(saved.name)
    await sandbox.stop()
  }

  override async stop(args: SandboxStopOptions): Promise<void> {
    await this.stopOf(args)
  }

  override async idle(args: SandboxStopOptions): Promise<void> {
    await this.stopOf(args)
  }

  override async delete(args: SandboxStopOptions): Promise<void> {
    await this.stopOf(args)
  }
}

/** A Vercel Sandbox provider on `@vercel/sandbox` v5. The package is an optional peer dependency. */
export const vercelSandbox = (options: VercelSandboxOptions = {}): AgentSandboxProvider =>
  new VercelSandbox(options)
