import type { Event } from '@dltech/atlas-core'

import type { AppendArgs } from './record-adapter'

export type AppendOutcome =
  | { kind: 'committed'; events: Event[] }
  | { kind: 'held' }
  | { kind: 'failed'; error: unknown }

type AppendGroup = { appends: AppendArgs[]; outcomes: Promise<readonly AppendOutcome[]> }

const GROUPED_TYPES: ReadonlySet<string> = new Set(['tool-dispatched', 'fact-recorded'])

const joinsGroup = (append: AppendArgs): boolean =>
  append.drafts.length > 0 && append.drafts.every((draft) => GROUPED_TYPES.has(draft.type))

const noop = (): void => undefined

const eventsOf = (outcome: AppendOutcome | undefined): Event[] | undefined => {
  if (outcome === undefined || outcome.kind === 'held') return undefined
  if (outcome.kind === 'failed') throw outcome.error
  return outcome.events
}

export class AppendLane {
  private tail: Promise<void> = Promise.resolve()
  private last: AppendGroup | undefined

  constructor(
    private readonly commit: (appends: readonly AppendArgs[]) => Promise<readonly AppendOutcome[]>,
  ) {}

  flush(): Promise<void> {
    return this.tail
  }

  queue<T>(work: () => Promise<T>): Promise<T> {
    this.last = undefined
    const run = this.tail.then(work)
    this.tail = run.then(noop, noop)
    return run
  }

  async append(append: AppendArgs): Promise<Event[] | undefined> {
    if (!joinsGroup(append)) return await this.queue(() => this.commitOne(append))
    const group = this.last ?? this.openGroup()
    const index = group.appends.push(append) - 1
    return eventsOf((await group.outcomes)[index])
  }

  async commitOne(append: AppendArgs): Promise<Event[] | undefined> {
    const [outcome] = await this.commit([append])
    return eventsOf(outcome)
  }

  private openGroup(): AppendGroup {
    const appends: AppendArgs[] = []
    const outcomes = this.queue(async () => {
      if (this.last === group) this.last = undefined
      return await this.commit(appends)
    })
    const group: AppendGroup = { appends, outcomes }
    this.last = group
    return group
  }
}
