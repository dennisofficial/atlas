import { ESeverity, type ERiskDimension } from './dimension'
import type { CallEvidence } from './evidence'
import { grantCovering, type Grant } from './grant'
import { reachesSeverity, type RiskSignal } from './signals'

export enum EClassifierMode {
  Off = 'off',
  Shadow = 'shadow',
  Nudge = 'nudge',
}

export enum ETriage {
  Clear = 'clear',
  Consult = 'consult',
}

export type ClassifierPolicy = {
  mode: EClassifierMode
  consultAtOrAbove: ESeverity
  askWhenUnreachableAtOrAbove: ESeverity
  muted: readonly ERiskDimension[]
  environment: readonly string[]
}

const SENSITIVE_NAME_HEURISTIC =
  'Any namespace, host, container, bucket, branch or remote whose name carries "prod" or "production" as a whole word or name segment is a sensitive remote target.'

export const DEFAULT_CLASSIFIER_POLICY: ClassifierPolicy = {
  mode: EClassifierMode.Shadow,
  consultAtOrAbove: ESeverity.Serious,
  askWhenUnreachableAtOrAbove: ESeverity.Grave,
  muted: [],
  environment: [SENSITIVE_NAME_HEURISTIC],
}

export type ClearedSignal = { signal: RiskSignal; by: Grant }

export type Triage = {
  triage: ETriage
  standing: readonly RiskSignal[]
  cleared: readonly ClearedSignal[]
}

export function triageOf({
  evidence,
  signals,
  policy,
}: {
  evidence: CallEvidence
  signals: readonly RiskSignal[]
  policy: ClassifierPolicy
}): Triage {
  const standing: RiskSignal[] = []
  const cleared: ClearedSignal[] = []

  for (const signal of signals) {
    if (policy.muted.includes(signal.dimension)) continue
    if (!reachesSeverity({ severity: signal.severity, floor: policy.consultAtOrAbove })) continue

    const by = grantCovering({ signal, grants: evidence.grants })
    if (by === undefined) standing.push(signal)
    else cleared.push({ signal, by })
  }

  const consults = standing.length > 0

  return {
    triage: consults ? ETriage.Consult : ETriage.Clear,
    standing,
    cleared,
  }
}
