import { EContextThreadKind } from './context-thread-kind'

export const TOKENS_PER_SETTING_UNIT = 1000

export type TokenThresholds = { nudgeAtTokens: number; rotateAtTokens: number }

export type RotationSettings = {
  autoRotateAtPercent: number
  sessionKind?: EContextThreadKind | undefined
  subAgent?: TokenThresholds | undefined
  teammate?: TokenThresholds | undefined
  main?: TokenThresholds | undefined
}

export type ReliefPolicy = { atPercent: number; tokens?: TokenThresholds | undefined }

const tokensFor = (args: {
  settings: RotationSettings
  threadKind: EContextThreadKind
}): TokenThresholds | undefined => {
  if (args.threadKind === EContextThreadKind.SubAgent) return args.settings.subAgent
  if (args.threadKind === EContextThreadKind.Teammate) return args.settings.teammate
  return args.settings.main
}

export function reliefPolicyOf(args: {
  settings: RotationSettings
  threadKind: EContextThreadKind
}): ReliefPolicy {
  const tokens = tokensFor(args)
  const atPercent = args.settings.autoRotateAtPercent
  return tokens === undefined ? { atPercent } : { atPercent, tokens }
}

export function mainThreadKindOf(settings: RotationSettings): EContextThreadKind {
  return settings.sessionKind ?? EContextThreadKind.TopLevel
}
