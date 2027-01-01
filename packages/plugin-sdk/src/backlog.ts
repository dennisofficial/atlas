import type { BacklogPlace, EBacklogState } from '@dltech/atlas-core'
import type {
  BacklogItemView,
  BacklogListOutput,
  BacklogOutcome,
  BacklogReadOutput,
  BacklogTargetState,
} from '@dltech/atlas-protocol'

export enum EBacklogRoutineWord {
  All = 'all',
  None = 'none',
}

export type PodBacklogScope = { routineId: string | null; name: string | null }

export type PodBacklogList = BacklogListOutput & { scope: PodBacklogScope | null }

export type PodBacklogListInput = {
  query?: string | undefined
  states?: readonly EBacklogState[] | undefined
  routine?: string | undefined
}

export type PodBacklogAddInput = {
  title: string
  problem: string
  evidence?: string | undefined
  report?: string | undefined
  routine?: string | undefined
  place?: BacklogPlace | undefined
}

export type PodBacklogUpdateInput = {
  number: number
  title?: string | undefined
  problem?: string | undefined
  evidence?: string | undefined
  report?: string | undefined
  routine?: string | undefined
  place?: BacklogPlace | undefined
  pullRequest?: { repo: string; number: number } | undefined
  to?: BacklogTargetState | undefined
}

export type PodBacklogClaimInput = { number: number; area: readonly string[] }

export type PodBacklogReleaseInput = { number: number; note?: string | undefined }

export type PodBacklogAskInput = {
  number: number
  question: string
  options: readonly string[]
  recommended: string
  why: string
}

export type PodBacklog = {
  list(input: PodBacklogListInput): Promise<PodBacklogList>
  read(args: { number: number }): Promise<BacklogReadOutput>
  add(input: PodBacklogAddInput): Promise<BacklogItemView>
  update(input: PodBacklogUpdateInput): Promise<BacklogOutcome>
  claim(input: PodBacklogClaimInput): Promise<BacklogOutcome>
  release(input: PodBacklogReleaseInput): Promise<BacklogOutcome>
  ask(input: PodBacklogAskInput): Promise<BacklogOutcome>
}

const noBacklog = (): never => {
  throw new Error('this session cannot reach the backlog of a project')
}

export const EMPTY_BACKLOG: PodBacklog = Object.freeze({
  list: async () => noBacklog(),
  read: async () => noBacklog(),
  add: async () => noBacklog(),
  update: async () => noBacklog(),
  claim: async () => noBacklog(),
  release: async () => noBacklog(),
  ask: async () => noBacklog(),
})
