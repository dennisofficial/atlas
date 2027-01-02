import { isReadOnlyOp } from '../ops'
import { ECallJournalState, MemoryCallStore, type CallJournal, type CallStore } from './call-store'

const STEP_KEY = /^(.+)\.\d+$/

const scopeOf = (key: string): string | undefined => STEP_KEY.exec(key)?.[1]

export class RoutedCallStore implements CallStore {
  private readonly memory = new MemoryCallStore()
  private readonly readsByScope = new Map<string, Set<string>>()
  private readonly keeping = new Map<string, Promise<void>>()

  constructor(private readonly durable: CallStore) {}

  prune(args?: Parameters<CallStore['prune']>[0]): Promise<void> {
    return this.durable.prune(args)
  }

  async listRunning(): Promise<readonly { key: string; journal: CallJournal }[]> {
    return (await this.durable.listRunning?.()) ?? []
  }

  seal(args: { key: string }): void {
    this.durable.seal?.(args)
  }

  get outputPath(): CallStore['outputPath'] {
    return this.durable.outputPath?.bind(this.durable)
  }

  readState(args: { key: string }): Promise<CallJournal | undefined> {
    return this.holding(args.key).readState(args)
  }

  async writeState(args: { key: string; journal: CallJournal }): Promise<void> {
    if (isReadOnlyOp(args.journal.op.op)) {
      this.remember(args.key)
      return await this.memory.writeState(args)
    }
    if (args.journal.state === ECallJournalState.Running) await this.keepReadsBefore(args.key)
    await this.durable.writeState(args)
  }

  appendOutput(args: { key: string; bytes: Uint8Array }): Promise<void> {
    return this.holding(args.key).appendOutput(args)
  }

  readOutput(args: { key: string; offset: number }): Promise<Uint8Array> {
    return this.holding(args.key).readOutput(args)
  }

  async remove(args: { key: string }): Promise<void> {
    const holding = this.holding(args.key)
    this.forget(args.key)
    await holding.remove(args)
  }

  private async keepReadsBefore(key: string): Promise<void> {
    const scope = scopeOf(key)
    if (scope === undefined) return
    const reads = [...(this.readsByScope.get(scope) ?? [])]
    await Promise.all(reads.map((read) => this.keepOnce(read)))
  }

  private keepOnce(key: string): Promise<void> {
    const underway = this.keeping.get(key)
    if (underway !== undefined) return underway
    const kept = this.keep(key).finally(() => this.keeping.delete(key))
    this.keeping.set(key, kept)
    return kept
  }

  private async keep(key: string): Promise<void> {
    const journal = this.memory.journalOf(key)
    if (journal?.state !== ECallJournalState.Done) return
    await this.durable.writeState({ key, journal })
    if (this.memory.journalOf(key) === undefined) {
      await this.durable.remove({ key })
      return
    }
    this.forget(key)
    await this.memory.remove({ key })
  }

  private remember(key: string): void {
    const scope = scopeOf(key)
    if (scope === undefined) return
    const reads = this.readsByScope.get(scope) ?? new Set<string>()
    this.readsByScope.set(scope, reads.add(key))
  }

  private forget(key: string): void {
    const scope = scopeOf(key)
    if (scope === undefined) return
    const reads = this.readsByScope.get(scope)
    reads?.delete(key)
    if (reads?.size === 0) this.readsByScope.delete(scope)
  }

  private holding(key: string): CallStore {
    return this.memory.journalOf(key) === undefined ? this.durable : this.memory
  }
}
