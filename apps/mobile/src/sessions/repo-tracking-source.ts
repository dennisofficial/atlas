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
let spans = new Map<string, RepoTrackingWireEntry[]>()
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

export const identifyRepoTracker = (next: string | null): void => {
  if (next === identity) return
  identity = next
  spans = new Map()
  inFlight.clear()
  publish()
}

export const resetRepoTracking = (): void => {
  identity = null
  spans = new Map()
  inFlight.clear()
  publish()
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

const writeSpan = (args: { spanKey: string; entries: readonly RepoTrackingWireEntry[] }): void => {
  spans = new Map(spans).set(args.spanKey, [...args.entries])
  publish()
}

export const loadRepoTracking = async (args: {
  api: RepoTrackingApi
  repos: readonly string[]
}): Promise<void> => {
  const span = repoSpanOf(args.repos)
  if (span.length === 0) return
  const spanKey = span.join(',')
  const running = inFlight.get(spanKey)
  if (running !== undefined) return running
  const owner = identity
  const finish = (): void => {
    if (inFlight.get(spanKey) === request) inFlight.delete(spanKey)
  }
  const request = fetchRepoTracking({ api: args.api, repos: span }).then(
    (entries) => {
      finish()
      if (identity === owner) writeSpan({ spanKey, entries })
    },
    () => finish(),
  )
  inFlight.set(spanKey, request)
  return request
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
  const hidden = hideInstallUrl(repoKey)
  try {
    await args.api.github.dismissAppInstallNotice.mutate({ repoFullName: repoKey })
  } catch (error) {
    restoreInstallUrl({ repoKey, hidden })
    throw error
  }
  await Promise.all(
    spansHolding(repoKey).map((spanKey) =>
      loadRepoTracking({ api: args.api, repos: spanKey.split(',') }),
    ),
  )
}
