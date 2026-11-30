const FOUND_ICON_TTL_MS = 30 * 24 * 60 * 60 * 1000

const MISSING_ICON_TTL_MS = 7 * 24 * 60 * 60 * 1000

export enum EMcpIconOutcome {
  Server = 'server',
  Brand = 'brand',
  None = 'none',
}

export enum EMcpIconFreshness {
  Fresh = 'fresh',
  Stale = 'stale',
}

export const iconFreshness = (args: {
  resolvedAt: Date
  outcome: EMcpIconOutcome
  now: Date
}): EMcpIconFreshness => {
  const ttl = args.outcome === EMcpIconOutcome.None ? MISSING_ICON_TTL_MS : FOUND_ICON_TTL_MS
  return args.now.getTime() - args.resolvedAt.getTime() < ttl
    ? EMcpIconFreshness.Fresh
    : EMcpIconFreshness.Stale
}
