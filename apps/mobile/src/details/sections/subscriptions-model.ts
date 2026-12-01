import { ESubscriptionTone } from '@dltech/atlas-core'
import type { SemanticTheme } from '@dltech/atlas-ui/tokens'

export enum ESubscriptionIcon {
  Bell = 'bell',
  PullRequest = 'git-pull-request',
  PullRequestDraft = 'git-pull-request-draft',
  PullRequestClosed = 'git-pull-request-closed',
  Merge = 'git-merge',
  RunPlay = 'circle-play',
}

export const subscriptionIconOf = (name: string): ESubscriptionIcon =>
  Object.values(ESubscriptionIcon).find((known) => known === name) ?? ESubscriptionIcon.Bell

export const subscriptionToneColorOf = (args: {
  tone: ESubscriptionTone
  theme: SemanticTheme
}): string => {
  const { tone, theme } = args
  if (tone === ESubscriptionTone.Open) return theme.prOpen
  if (tone === ESubscriptionTone.Merged) return theme.prMerged
  if (tone === ESubscriptionTone.Closed) return theme.prClosed
  if (tone === ESubscriptionTone.Failed) return theme.destructive
  if (tone === ESubscriptionTone.Running) return theme.warning
  return theme.mutedForeground
}

export const shownSubscriptionsOf = <Row extends { id: string }>(args: {
  rows: readonly Row[]
  removing: ReadonlySet<string>
}): Row[] => args.rows.filter((row) => !args.removing.has(row.id))

export const livingRemovalsOf = (args: {
  rows: readonly { id: string }[]
  removing: ReadonlySet<string>
}): ReadonlySet<string> => {
  const live = new Set(args.rows.map((row) => row.id))
  const kept = [...args.removing].filter((id) => live.has(id))
  return kept.length === args.removing.size ? args.removing : new Set(kept)
}

export const withRemoval = (args: {
  removing: ReadonlySet<string>
  id: string
}): ReadonlySet<string> => new Set(args.removing).add(args.id)

export const withoutRemoval = (args: {
  removing: ReadonlySet<string>
  id: string
}): ReadonlySet<string> => new Set([...args.removing].filter((held) => held !== args.id))
