import { ESessionChangeDomain, type SessionChange } from '@dltech/atlas-protocol'

export enum EChangeScope {
  None = 'none',
  PullRequest = 'pull-request',
  Full = 'full',
}

const RANK: Record<EChangeScope, number> = {
  [EChangeScope.None]: 0,
  [EChangeScope.PullRequest]: 1,
  [EChangeScope.Full]: 2,
}

const SCOPE_OF_DOMAIN: Record<ESessionChangeDomain, EChangeScope> = {
  [ESessionChangeDomain.Worktree]: EChangeScope.None,
  [ESessionChangeDomain.PullRequest]: EChangeScope.PullRequest,
  [ESessionChangeDomain.Record]: EChangeScope.Full,
}

export const widerScope = (args: {
  current: EChangeScope | undefined
  next: EChangeScope
}): EChangeScope =>
  args.current === undefined || RANK[args.next] > RANK[args.current] ? args.next : args.current

export const scopeOfChange = (change: SessionChange): EChangeScope => {
  const { domains } = change
  if (domains === undefined || domains.length === 0) return EChangeScope.Full
  let scope: EChangeScope | undefined
  for (const domain of domains) {
    scope = widerScope({ current: scope, next: SCOPE_OF_DOMAIN[domain] })
  }
  return scope ?? EChangeScope.Full
}
