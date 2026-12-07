import { contextWindowLabel } from './context-window-label'

export enum EContextTone {
  Unknown = 'unknown',
  Neutral = 'neutral',
  Warning = 'warning',
  Danger = 'danger',
}

export type ContextToneThresholds = {
  warnAtTokens: number
  dangerAtTokens: number
}

export type ContextToneReading = {
  used: number | null
  window: number | null
}

export type ContextToneLimits = {
  warnAt: number | null
  dangerAt: number | null
}

export const CONTEXT_WARN_PERCENT = 70
export const CONTEXT_DANGER_PERCENT = 90
export const DEFAULT_CONTEXT_WARN_AT_K = 200
export const DEFAULT_CONTEXT_DANGER_AT_K = 400

const TOKENS_PER_K = 1_000

export const contextToneThresholdsOf = (args: {
  warnAtK: number
  dangerAtK: number
}): ContextToneThresholds => ({
  warnAtTokens: Math.max(0, args.warnAtK) * TOKENS_PER_K,
  dangerAtTokens: Math.max(0, args.dangerAtK) * TOKENS_PER_K,
})

export const DEFAULT_CONTEXT_TONE_THRESHOLDS: ContextToneThresholds = contextToneThresholdsOf({
  warnAtK: DEFAULT_CONTEXT_WARN_AT_K,
  dangerAtK: DEFAULT_CONTEXT_DANGER_AT_K,
})

const firstLimitOf = (args: {
  tokens: number
  window: number | null
  percent: number
}): number | null => {
  const byTokens = args.tokens > 0 ? args.tokens : null
  const byPercent =
    args.window === null || args.window <= 0 ? null : (args.window * args.percent) / 100
  if (byTokens === null) return byPercent
  if (byPercent === null) return byTokens
  return Math.min(byTokens, byPercent)
}

export function contextToneLimitsOf(
  args: { window: number | null } & ContextToneThresholds,
): ContextToneLimits {
  const warnAt = firstLimitOf({
    tokens: args.warnAtTokens,
    window: args.window,
    percent: CONTEXT_WARN_PERCENT,
  })
  const dangerAt = firstLimitOf({
    tokens: args.dangerAtTokens,
    window: args.window,
    percent: CONTEXT_DANGER_PERCENT,
  })
  if (warnAt === null || dangerAt === null) return { warnAt, dangerAt }
  return { warnAt: Math.min(warnAt, dangerAt), dangerAt }
}

export function contextToneOf(args: ContextToneReading & ContextToneThresholds): EContextTone {
  if (args.used === null) return EContextTone.Unknown
  const limits = contextToneLimitsOf(args)
  if (limits.dangerAt !== null && args.used >= limits.dangerAt) return EContextTone.Danger
  if (limits.warnAt !== null && args.used >= limits.warnAt) return EContextTone.Warning
  return EContextTone.Neutral
}

const tokensLabelOf = (tokens: number): string =>
  tokens < TOKENS_PER_K ? String(Math.round(tokens)) : contextWindowLabel(tokens)

const nextStepOf = (args: { used: number; limits: ContextToneLimits }): string | null => {
  const { warnAt, dangerAt } = args.limits
  const warnsFirst = warnAt !== null && warnAt !== dangerAt && args.used < warnAt
  if (warnsFirst) return `yellow from ${tokensLabelOf(warnAt)}`
  if (dangerAt !== null) return `red from ${tokensLabelOf(dangerAt)}`
  return null
}

export function contextToneCaptionOf(
  args: ContextToneReading & ContextToneThresholds,
): string | null {
  if (args.used === null) return null
  const size =
    args.window === null || args.window <= 0
      ? tokensLabelOf(args.used)
      : `${tokensLabelOf(args.used)} of ${tokensLabelOf(args.window)}`
  const next = nextStepOf({ used: args.used, limits: contextToneLimitsOf(args) })
  return next === null ? size : `${size}, ${next}`
}
