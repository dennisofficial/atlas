import { ERunFailureKind, type RunFailureAgent } from '../events/run-failure'
import type { EProviderFailureKind } from '../models/provider-failure'

export enum ERepairSource {
  Failure = 'failure',
  Waiting = 'waiting',
}

export type CredentialRepair = {
  source: ERepairSource
  providerId: string | null
  modelId: string | null
  accountId: string | null
  kind: ERunFailureKind
  reason: EProviderFailureKind | null
  resetAt: string | null
  since: string
  seq: number
  main: boolean
  agents: readonly RunFailureAgent[]
}

export const REPAIRABLE_FAILURE_KINDS: ReadonlySet<ERunFailureKind> = new Set([
  ERunFailureKind.Auth,
  ERunFailureKind.Quota,
  ERunFailureKind.MissingCredential,
  ERunFailureKind.Delivery,
])

export type OpenStop = {
  seq: number
  at: string
  source: ERepairSource
  providerId: string | null
  accountId: string | null
  modelId: string | null
  kind: ERunFailureKind
  reason: EProviderFailureKind | null
  resetAt: string | null
  main: boolean
  agent: RunFailureAgent | null
}
