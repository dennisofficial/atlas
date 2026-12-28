import { EContextThreadKind } from './context-thread-kind'
import type { SummarySettings } from './summary-policy'

export const TOKENS_PER_SETTING_UNIT = 1000

export type TokenThresholds = { nudgeAtTokens: number; rotateAtTokens: number }

export type RotationSettings = {
  autoRotateAtPercent: number
  autoRotateEnabled?: boolean | undefined
  summary?: SummarySettings | undefined
  sessionKind?: EContextThreadKind | undefined
  subAgent?: TokenThresholds | undefined
  teammate?: TokenThresholds | undefined
  main?: TokenThresholds | undefined
}

export type ReliefPolicy = {
  atPercent: number
  rotateEnabled?: boolean | undefined
  tokens?: TokenThresholds | undefined
}

const tokensFor = (args: {
  settings: RotationSettings
  threadKind: EContextThreadKind
}): TokenThresholds | undefined => {
  if (args.threadKind === EContextThreadKind.SubAgent) return args.settings.subAgent
  if (args.threadKind === EContextThreadKind.Teammate) return args.settings.teammate
  return args.settings.main
}

export const rotatesAutomatically = (args: {
  settings: RotationSettings
  threadKind: EContextThreadKind
}): boolean =>
  args.threadKind === EContextThreadKind.SubAgent || (args.settings.autoRotateEnabled ?? true)

export function reliefPolicyOf(args: {
  settings: RotationSettings
  threadKind: EContextThreadKind
}): ReliefPolicy {
  const tokens = tokensFor(args)
  const atPercent = args.settings.autoRotateAtPercent
  const rotateEnabled = rotatesAutomatically(args)
  return tokens === undefined ? { atPercent, rotateEnabled } : { atPercent, rotateEnabled, tokens }
}

export function summarySettingsOf(settings: RotationSettings): SummarySettings | undefined {
  return settings.summary
}

export function mainThreadKindOf(settings: RotationSettings): EContextThreadKind {
  return settings.sessionKind ?? EContextThreadKind.TopLevel
}
