import type { PrFoldState } from './pr-fold-state'
import { EPrSource, type EPrState, type MergeabilitySample } from './pr-observation'
import { normalizedPrRepo } from './pr-repo'

export type StoredPullColumns = {
  title: string
  url: string
  state: string
  headBranch: string
  headSha: string
  headRepoFullName: string | null
  baseBranch: string
  pullUpdatedAt: Date | null
  pullReadAt: Date | null
  closedAt: Date | null
  mergedAt: Date | null
}

export type StoredMergeabilityColumns = {
  mergeable: boolean | null
  mergeClean: boolean | null
  mergeableHeadSha: string | null
  mergeableBaseRef: string | null
  mergeableObservedAt: Date | null
}

export type StoredPrRow = StoredPullColumns &
  StoredMergeabilityColumns & { repoFullName: string; prNumber: number; version: number }

const dateOf = (iso: string | null | undefined): Date | null =>
  iso === null || iso === undefined ? null : new Date(iso)

const isoOf = (date: Date | null): string | null => date?.toISOString() ?? null

function mergeabilityOfScope(state: PrFoldState): MergeabilitySample | null {
  const held = state.mergeability
  const pull = state.pull
  if (held === null || pull === null) return null

  return held.headSha === pull.headSha && held.baseBranch === pull.baseBranch ? held : null
}

export function storedPrColumnsOf(
  state: PrFoldState,
): (StoredPullColumns & StoredMergeabilityColumns) | null {
  const pull = state.pull
  if (pull === null) return null
  const mergeability = mergeabilityOfScope(state)

  return {
    title: pull.title,
    url: pull.url,
    state: pull.state,
    headBranch: pull.headBranch,
    headSha: pull.headSha,
    headRepoFullName:
      pull.headRepoFullName === null ? null : normalizedPrRepo(pull.headRepoFullName),
    baseBranch: pull.baseBranch,
    pullUpdatedAt: dateOf(pull.pullUpdatedAt),
    pullReadAt: dateOf(pull.readAt),
    closedAt: dateOf(pull.closedAt),
    mergedAt: dateOf(pull.mergedAt),
    mergeable: mergeability?.mergeable ?? null,
    mergeClean: mergeability?.mergeClean ?? null,
    mergeableHeadSha: mergeability?.headSha ?? null,
    mergeableBaseRef: mergeability?.baseBranch ?? null,
    mergeableObservedAt: dateOf(mergeability?.observedAt),
  }
}

function mergeabilityOfStored(row: StoredPrRow): MergeabilitySample | null {
  if (
    row.mergeableHeadSha === null ||
    row.mergeableBaseRef === null ||
    row.mergeableObservedAt === null
  ) {
    return null
  }

  return {
    headSha: row.mergeableHeadSha,
    baseBranch: row.mergeableBaseRef,
    mergeable: row.mergeable,
    mergeClean: row.mergeClean,
    observedAt: row.mergeableObservedAt.toISOString(),
  }
}

export function foldStateOfStoredPr(row: StoredPrRow): PrFoldState {
  return {
    repoFullName: row.repoFullName,
    prNumber: row.prNumber,
    pull: {
      repoFullName: row.repoFullName,
      prNumber: row.prNumber,
      title: row.title,
      url: row.url,
      state: row.state as EPrState,
      headBranch: row.headBranch,
      headSha: row.headSha,
      headRepoFullName: row.headRepoFullName,
      baseBranch: row.baseBranch,
      pullUpdatedAt: isoOf(row.pullUpdatedAt),
      readAt: isoOf(row.pullReadAt),
      closedAt: isoOf(row.closedAt),
      mergedAt: isoOf(row.mergedAt),
      source: EPrSource.WebhookPull,
    },
    mergeability: mergeabilityOfStored(row),
    checks: null,
    version: row.version,
  }
}
