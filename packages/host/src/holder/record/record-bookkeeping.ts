import {
  bookFactWith,
  bookFactsWithPrefix,
  bookRetriesWithPrefix,
  type BookState,
  type BranchObservation,
  type DispatchedCall,
  type FactLookup,
  type RecordedFact,
  type ScheduledRetry,
  type WorkspaceRecord,
} from '@dltech/atlas-core'

export type { DispatchedCall, FactLookup, RecordedFact } from '@dltech/atlas-core'

export class RecordBookkeeping {
  constructor(private readonly book: () => BookState) {}

  findDispatched(callId: string): DispatchedCall | undefined {
    return this.book().dispatched.get(callId)
  }

  fact(key: string): FactLookup {
    const found = bookFactWith({ state: this.book(), key })
    return found.found ? { found: true, value: found.value } : { found: false }
  }

  factsWithPrefix(prefix: string): RecordedFact[] {
    return bookFactsWithPrefix({ state: this.book(), prefix }).map((fact) => ({
      key: fact.key,
      kind: fact.kind,
      value: fact.value,
    }))
  }

  retry(key: string): ScheduledRetry | undefined {
    return this.book().firstRetries.get(key)
  }

  retriesWithPrefix(prefix: string): ScheduledRetry[] {
    return [...bookRetriesWithPrefix({ state: this.book(), prefix })]
  }

  lastObservation(repo: string): BranchObservation | undefined {
    return this.book().observations.get(repo)
  }

  hasObservation(): boolean {
    return this.book().observations.size > 0
  }

  workspace(): WorkspaceRecord {
    return this.book().workspaceRecord
  }

  lastUserSaidSeq(): number {
    return this.book().userSaidSeq
  }
}
