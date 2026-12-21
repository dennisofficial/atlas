import { repoIdentityOf, type RepoTrackingWireEntry } from '@dltech/atlas-core'

export type RepoTrackingApi = {
  github: {
    repoTracking: {
      query(input: { repos: string[] }): Promise<{ repos: RepoTrackingWireEntry[] }>
    }
    dismissAppInstallNotice: {
      mutate(input: { repoFullName: string }): Promise<void>
    }
  }
}

export type RepoTrackingSnapshot = {
  identity: string | null
  spans: Readonly<Record<string, readonly RepoTrackingWireEntry[]>>
}

const listeners = new Set<() => void>()
const inFlight = new Map<string, Promise<void>>()
let identity: string | null = null
let generation = 0
let spans = new Map<string, RepoTrackingWireEntry[]>()
let dismissedRepos = new Set<string>()
let requested = new Map<string, number>()
let sequence = 0
let view: RepoTrackingSnapshot = { identity, spans: {} }

const publish = (): void => {
  view = { identity, spans: Object.fromEntries(spans) }
  for (const listener of [...listeners]) listener()
}

export const subscribeRepoTracking = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const repoTrackingSnapshot = (): RepoTrackingSnapshot => view

const forget = (): void => {
  generation += 1
  spans = new Map()
  dismissedRepos = new Set()
  requested = new Map()
  inFlight.clear()
  publish()
}

export const identifyRepoTracker = (next: string | null): void => {
  if (next === identity) return
  identity = next
  forget()
}

export const resetRepoTracking = (): void => {
  identity = null
  forget()
}

export const repoSpanOf = (repos: readonly string[]): string[] =>
  [...new Set(repos.map((repo) => repoIdentityOf(repo)))]
    .filter((repo): repo is string => repo !== undefined)
    .sort()

export const fetchRepoTracking = async (args: {
  api: RepoTrackingApi
  repos: readonly string[]
}): Promise<RepoTrackingWireEntry[]> => {
  if (args.repos.length === 0) return []
  const answer = await args.api.github.repoTracking.query({ repos: [...args.repos] })
  return answer.repos
}

const withoutDismissedInstallUrls = (
  entries: readonly RepoTrackingWireEntry[],
): RepoTrackingWireEntry[] =>
  entries.map((entry) => {
    if (entry.installUrl === undefined) return entry
    const repoKey = repoIdentityOf(entry.repoFullName)
    return repoKey !== undefined && dismissedRepos.has(repoKey)
      ? { ...entry, installUrl: undefined }
      : entry
  })

const writeSpan = (args: { spanKey: string; entries: readonly RepoTrackingWireEntry[] }): void => {
  spans = new Map(spans).set(args.spanKey, withoutDismissedInstallUrls(args.entries))
  publish()
}

const ask = (args: {
  api: RepoTrackingApi
  span: readonly string[]
  spanKey: string
}): Promise<void> => {
  const owner = generation
  const token = sequence + 1
  sequence = token
  requested.set(args.spanKey, token)

  const request = fetchRepoTracking({ api: args.api, repos: args.span }).then(
    (entries) => {
      if (inFlight.get(args.spanKey) === request) inFlight.delete(args.spanKey)
      if (generation !== owner) return
      if (requested.get(args.spanKey) !== token) return
      writeSpan({ spanKey: args.spanKey, entries })
    },
    () => {
      if (inFlight.get(args.spanKey) === request) inFlight.delete(args.spanKey)
    },
  )
  inFlight.set(args.spanKey, request)
  return request
}

export const loadRepoTracking = async (args: {
  api: RepoTrackingApi
  repos: readonly string[]
  fresh?: boolean
}): Promise<void> => {
  const span = repoSpanOf(args.repos)
  if (span.length === 0) return
  const spanKey = span.join(',')
  if (args.fresh !== true) {
    const running = inFlight.get(spanKey)
    if (running !== undefined) return running
  }
  return ask({ api: args.api, span, spanKey })
}

const spansHolding = (repoKey: string): string[] =>
  [...spans.keys()].filter((spanKey) =>
    (spans.get(spanKey) ?? []).some((entry) => repoIdentityOf(entry.repoFullName) === repoKey),
  )

export const refreshRepoTracking = async (args: { api: RepoTrackingApi }): Promise<void> => {
  const spanKeys = [...spans.keys()]
  await Promise.all(
    spanKeys.map((spanKey) => loadRepoTracking({ api: args.api, repos: spanKey.split(',') })),
  )
}

const hideInstallUrl = (repoKey: string): Map<string, RepoTrackingWireEntry> => {
  const hidden = new Map<string, RepoTrackingWireEntry>()
  const next = new Map(spans)
  for (const [spanKey, entries] of spans) {
    const mapped = entries.map((entry) => {
      if (repoIdentityOf(entry.repoFullName) !== repoKey) return entry
      hidden.set(spanKey, entry)
      return entry.installUrl === undefined ? entry : { ...entry, installUrl: undefined }
    })
    if (mapped.some((entry, index) => entry !== entries[index])) next.set(spanKey, mapped)
  }
  if (hidden.size === 0) return hidden
  spans = next
  publish()
  return hidden
}

const restoreInstallUrl = (args: {
  repoKey: string
  hidden: Map<string, RepoTrackingWireEntry>
}): void => {
  if (args.hidden.size === 0) return
  const next = new Map(spans)
  for (const [spanKey, entry] of args.hidden) {
    const entries = next.get(spanKey)
    if (entries === undefined) continue
    next.set(
      spanKey,
      entries.map((current) =>
        repoIdentityOf(current.repoFullName) === args.repoKey ? entry : current,
      ),
    )
  }
  spans = next
  publish()
}

export const dismissAppInstallNotice = async (args: {
  api: RepoTrackingApi
  repoFullName: string
}): Promise<void> => {
  const repoKey = repoIdentityOf(args.repoFullName)
  if (repoKey === undefined) {
    await args.api.github.dismissAppInstallNotice.mutate({
      repoFullName: args.repoFullName,
    })
    return
  }
  const owner = generation
  const hidden = hideInstallUrl(repoKey)
  dismissedRepos = new Set(dismissedRepos).add(repoKey)
  try {
    await args.api.github.dismissAppInstallNotice.mutate({ repoFullName: repoKey })
  } catch (error) {
    if (generation === owner) {
      const next = new Set(dismissedRepos)
      next.delete(repoKey)
      dismissedRepos = next
      restoreInstallUrl({ repoKey, hidden })
    }
    throw error
  }
  if (generation !== owner) return
  await Promise.all(
    spansHolding(repoKey).map((spanKey) =>
      loadRepoTracking({ api: args.api, repos: spanKey.split(','), fresh: true }),
    ),
  )
}
