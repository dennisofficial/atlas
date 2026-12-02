import { EPodResizeProbe, type ESandboxType, type PodShape } from '@dltech/atlas-core'

export type SandboxCredentials = { apiKey: string }

export type SandboxTarget = { sandboxSessionId: string; credentials: SandboxCredentials }

export type WakeStages = {
  instanceStartMs?: number | undefined
  daemonReadyMs?: number | undefined
  settleWaitMs?: number | undefined
  startCallMs?: number | undefined
  startRetries?: number | undefined
  runningWaitMs?: number | undefined
  createCallMs?: number | undefined
  createRunningMs?: number | undefined
  retries?: number | undefined
  sleptForMs?: number | undefined
}

export type DaemonEndpoint = {
  url: string
  token: string
  sandboxName: string
  vcpus?: number | undefined
  memoryGb?: number | undefined
  diskGb?: number | undefined
  start?: EPodStart | undefined
  stages?: WakeStages | undefined
  daemonVersionDeferred?: boolean | undefined
}

export type DaemonHello = {
  version: string
  protocol?: number | undefined
  minProtocol?: number | undefined
}

/** How the pod came to answer this wake. `Running` is a pod that was already up. */
export enum EPodStart {
  Created = 'created',
  Woke = 'woke',
  Repaired = 'repaired',
  Running = 'running',
}

export type PodResizeOutcome = 'restarted' | 'unchanged' | 'stored' | 'absent'

/** One pod sandbox a provider holds, named by its pod session rather than by any provider's name. */
export type SandboxListing = {
  sandboxSessionId: string
  running: boolean
  createdAt: number
}

export abstract class SandboxProvider {
  abstract wake(args: {
    target: SandboxTarget
    signal: AbortSignal
    vcpus?: number | undefined
    memoryGb?: number | undefined
    diskGb?: number | undefined
    sandboxType?: ESandboxType | undefined
  }): Promise<DaemonEndpoint>
  abstract stop(args: { target: SandboxTarget }): Promise<void>
  abstract keepAlive(args: { target: SandboxTarget; until: number }): Promise<void>
  abstract resize(args: {
    target: SandboxTarget
    shape: PodShape
    diskGb?: number | undefined
  }): Promise<PodResizeOutcome>
  /**
   * Idempotent: a sandbox that is already gone is success, and a running one is left untouched —
   * only stopped storage is deleted, so a pod that came alive is never deleted under its user.
   */
  abstract delete(args: { target: SandboxTarget }): Promise<void>
  /** Every pod sandbox this provider created for the credentials, all pages of them. */
  abstract list(args: { credentials: SandboxCredentials }): Promise<readonly SandboxListing[]>
  async instanceIdOf(_args: { target: SandboxTarget }): Promise<string | undefined> {
    return undefined
  }
  /** How long the sandbox has slept, or undefined when it is not asleep. */
  async sleepAgeMsOf(_args: { target: SandboxTarget }): Promise<number | undefined> {
    return undefined
  }
  async verifyDaemon(_args: {
    target: SandboxTarget
    signal: AbortSignal
    hello?: DaemonHello | undefined
  }): Promise<void> {}

  podDiskGb(): number | undefined {
    return undefined
  }

  async resizeState(_args: { target: SandboxTarget; shape: PodShape }): Promise<EPodResizeProbe> {
    return EPodResizeProbe.Unknown
  }
}
