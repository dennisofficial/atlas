import type { PodShape } from '@dltech/atlas-core'
import { existsSync, readFileSync } from 'node:fs'

import { daemonToken } from '@dltech/atlas-protocol/engine'

import {
  EPodStart,
  SandboxProvider,
  type DaemonEndpoint,
  type SandboxCredentials,
  type SandboxListing,
  type SandboxTarget,
  type PodResizeOutcome,
} from '@dltech/atlas-pods/sandbox/sandbox-provider'
import { sandboxNameOf } from '@dltech/atlas-pods/sandbox/sandbox-names'

export const WAKE_GATE_FAIL_PREFIX = 'fail:'

const WAKE_GATE_POLL_MS = 50

export class FixedEndpointSandboxProvider extends SandboxProvider {
  constructor(
    private readonly args: {
      url: string
      daemonSecret: string
      urls?: Record<string, string> | undefined
      urlFile?: string | undefined
      wakeGateFile?: string | undefined
      instanceIdFile?: string | undefined
    },
  ) {
    super()
  }

  async wake(args: { target: SandboxTarget; signal: AbortSignal }): Promise<DaemonEndpoint> {
    await this.heldUntilReleased(args.signal)
    const sandboxName = sandboxNameOf(args.target.sandboxSessionId)
    return {
      url: this.urlOf(args.target.sandboxSessionId),
      token: daemonToken({ secret: this.args.daemonSecret, sandboxName }),
      sandboxName,
      start: EPodStart.Running,
    }
  }

  override async instanceIdOf(_args: { target: SandboxTarget }): Promise<string | undefined> {
    const file = this.args.instanceIdFile
    if (file === undefined || !existsSync(file)) return undefined
    return readFileSync(file, 'utf8').trim()
  }

  private async heldUntilReleased(signal: AbortSignal): Promise<void> {
    const gate = this.args.wakeGateFile
    if (gate === undefined) return
    while (!existsSync(gate)) {
      signal.throwIfAborted()
      await new Promise<void>((resolve) => {
        setTimeout(resolve, WAKE_GATE_POLL_MS)
      })
    }
    const verdict = readFileSync(gate, 'utf8').trim()
    if (verdict.startsWith(WAKE_GATE_FAIL_PREFIX)) {
      throw new Error(verdict.slice(WAKE_GATE_FAIL_PREFIX.length).trim())
    }
  }

  private urlOf(sandboxSessionId: string): string {
    if (this.args.urlFile !== undefined) return readFileSync(this.args.urlFile, 'utf8').trim()
    return this.args.urls?.[sandboxSessionId] ?? this.args.url
  }

  async stop(_args: { target: SandboxTarget }): Promise<void> {}

  async keepAlive(_args: { target: SandboxTarget; until: number }): Promise<void> {}

  async resize(_args: { target: SandboxTarget; shape: PodShape }): Promise<PodResizeOutcome> {
    return 'restarted'
  }

  async delete(_args: { target: SandboxTarget }): Promise<void> {}

  async list(_args: { credentials: SandboxCredentials }): Promise<readonly SandboxListing[]> {
    return []
  }
}
