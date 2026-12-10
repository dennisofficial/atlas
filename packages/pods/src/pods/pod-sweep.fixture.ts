import {
  SandboxProvider,
  type DaemonEndpoint,
  type PodResizeOutcome,
  type RetiredSandboxListing,
  type SandboxCredentials,
  type SandboxListing,
  type SandboxTarget,
} from '../sandbox/sandbox-provider'
import type { PodFence, PodSweepScope } from './pod-sweep'

export const NOW = new Date('2026-11-10T06:00:00Z')
export const hoursAgo = (hours: number): number => NOW.getTime() - hours * 60 * 60 * 1_000

export const AGENT37_CREDENTIALS: SandboxCredentials = { apiKey: 'key' }

export const listing = (args: {
  sandboxSessionId: string
  running?: boolean
  createdAt?: number
}): SandboxListing => ({
  sandboxSessionId: args.sandboxSessionId,
  running: args.running ?? false,
  createdAt: args.createdAt ?? hoursAgo(25),
})

export const retiredListing = (args: {
  instanceId: string
  sandboxSessionId: string
  running?: boolean
  retiredAt?: number | undefined
}): RetiredSandboxListing => ({
  instanceId: args.instanceId,
  sandboxSessionId: args.sandboxSessionId,
  running: args.running ?? false,
  retiredAt: args.retiredAt,
})

export class FakeSandboxProvider extends SandboxProvider {
  readonly stopped: string[] = []
  readonly deleted: string[] = []
  readonly credentialsSeen: SandboxCredentials[] = []
  readonly retiredSlept: string[] = []
  readonly retiredDeleted: string[] = []

  constructor(
    private readonly args: {
      listings?: readonly SandboxListing[]
      retired?: readonly RetiredSandboxListing[]
      failList?: string
      failStop?: string
      failDelete?: string
      failRetiredList?: string
      failRetiredDelete?: string
    },
  ) {
    super()
  }

  async list(args: { credentials: SandboxCredentials }): Promise<readonly SandboxListing[]> {
    this.credentialsSeen.push(args.credentials)
    if (this.args.failList !== undefined) throw new Error(this.args.failList)
    return this.args.listings ?? []
  }

  override async listRetired(): Promise<readonly RetiredSandboxListing[]> {
    if (this.args.failRetiredList !== undefined) throw new Error(this.args.failRetiredList)
    return this.args.retired ?? []
  }

  override async sleepRetired(args: { instanceId: string }): Promise<void> {
    this.retiredSlept.push(args.instanceId)
  }

  override async deleteRetired(args: { instanceId: string }): Promise<void> {
    if (this.args.failRetiredDelete !== undefined) throw new Error(this.args.failRetiredDelete)
    this.retiredDeleted.push(args.instanceId)
  }

  async stop(args: { target: SandboxTarget }): Promise<void> {
    if (this.args.failStop !== undefined) throw new Error(this.args.failStop)
    this.stopped.push(args.target.sandboxSessionId)
  }

  async delete(args: { target: SandboxTarget }): Promise<void> {
    if (this.args.failDelete !== undefined) throw new Error(this.args.failDelete)
    this.deleted.push(args.target.sandboxSessionId)
  }

  async wake(): Promise<DaemonEndpoint> {
    throw new Error('the sweep never wakes a pod')
  }

  async keepAlive(): Promise<void> {
    throw new Error('the sweep never touches a deadline')
  }

  async resize(): Promise<PodResizeOutcome> {
    throw new Error('the sweep never resizes a pod')
  }
}

export const scope = (sandbox: SandboxProvider): PodSweepScope => ({
  label: 'platform/agent37',
  credentials: AGENT37_CREDENTIALS,
  sandbox,
})

export const noPods = { live: new Set<string>(), retirable: new Map<string, number>() }

export const actDirectly: PodFence = async ({ act }) => {
  await act()
  return 'acted'
}
