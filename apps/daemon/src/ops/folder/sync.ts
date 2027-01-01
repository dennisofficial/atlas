import { messageOf } from '@dltech/atlas-core'
import {
  FOLDER_NOTES_FILE,
  FOLDER_NOTES_MAX_BYTES,
  type FolderProblem,
  type FolderSyncOp,
  type FolderSyncResult,
} from '@dltech/atlas-protocol'

import { TreeWatch } from '../watch/tree'
import { recoverAsides } from './aside'
import { Baseline } from './baseline'
import { conflictOf } from './conflict-name'
import { ensureRoot, hashFile, removeStaged, scanFolder } from './disk'
import { bodyOf, pullFolder, type PassContext } from './pull'
import { pushFolder } from './push'
import { takeSnapshot } from './snapshot'
import { FolderStore } from './store'

const DEBOUNCE_MS = 500
const SETTLE_MS = 60
const PULL_ATTEMPTS = 3
const RETRY_MS = 1_000
const RETRY_MAX_MS = 60_000

type Access = Pick<FolderSyncOp, 'root' | 'access' | 'snapshot'>

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

const within = async (args: { work: Promise<void>; waitMs: number }): Promise<string | null> => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const expired = new Promise<string>((resolve) => {
    timer = setTimeout(() => resolve('the saved copy did not answer in time'), args.waitMs)
  })
  try {
    return await Promise.race([args.work.then(() => null, messageOf), expired])
  } finally {
    clearTimeout(timer)
  }
}

export class FolderSync {
  private target: Access | undefined
  private baseline: { rootId: string; root: string; held: Baseline } | undefined
  private watch: { rootId: string; tree: TreeWatch } | undefined
  private tail: Promise<unknown> = Promise.resolve()
  private snapshotting: Promise<void> | undefined
  private queuedPull: Promise<void> | undefined
  private queuedSave: Promise<void> | undefined
  private timer: { handle: ReturnType<typeof setTimeout>; dueAt: number } | undefined
  private pullProblems: readonly FolderProblem[] = []
  private pushProblems: readonly FolderProblem[] = []
  private pullOwed = false
  private saveFailure: string | null = null
  private retries = 0
  private lastPassMs = 0
  private stopped = false

  constructor(private readonly args: { home: string }) {}

  async sync(op: FolderSyncOp): Promise<FolderSyncResult> {
    this.target = { root: op.root, access: op.access, snapshot: op.snapshot }
    if (op.pull) this.pullOwed = true
    const work = op.pull ? this.pullChanges() : this.saveChanges()
    const failure = await within({ work, waitMs: op.waitMs })
    if (op.pull || failure !== null) this.schedule(0)
    return await this.report({
      root: op.root,
      pulled: op.pull && failure === null,
      failure,
      saveFailure: op.pull ? this.saveFailure : (failure ?? this.saveFailure),
    })
  }

  async stop(): Promise<void> {
    this.stopped = true
    clearTimeout(this.timer?.handle)
    this.watch?.tree.close()
    await this.snapshotting?.catch(() => undefined)
    await this.tail
  }

  private exclusive(run: () => Promise<void>): Promise<void> {
    const next = this.tail.then(run)
    this.tail = next.catch(() => undefined)
    return next
  }

  private async context(): Promise<PassContext & { snapshot: string }> {
    const { target } = this
    if (target === undefined) throw new Error('the folder was not opened')
    const rootId = await ensureRoot(target.root)
    if (this.baseline?.rootId !== rootId || this.baseline.root !== target.root) {
      const held = Baseline.open({ home: this.args.home, root: target.root, rootId })
      this.baseline = { rootId, root: target.root, held }
    }
    this.arm({ root: target.root, rootId })
    return {
      root: target.root,
      store: new FolderStore(target.access),
      baseline: this.baseline.held,
      snapshot: target.snapshot,
    }
  }

  private arm(args: { root: string; rootId: string }): void {
    if (this.watch?.rootId === args.rootId) return
    this.watch?.tree.close()
    const handleChange = (): void => this.schedule(Math.max(DEBOUNCE_MS, this.lastPassMs * 4))
    const handleError = (error: unknown): void => {
      console.error(`atlas-daemon folder watch failed: ${messageOf(error)}`)
      this.watch = undefined
      handleChange()
    }
    const tree = new TreeWatch({ root: args.root, onChange: handleChange, onError: handleError })
    this.watch = { rootId: args.rootId, tree }
    tree.start()
  }

  private async pull(): Promise<void> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        const context = await this.context()
        const stuck = await recoverAsides(context)
        await removeStaged(context.root)
        const remote = await context.store.listLive()
        this.pullProblems = [...stuck, ...(await pullFolder({ ...context, remote }))]
        const first = this.pullProblems[0]
        if (first !== undefined && attempt < PULL_ATTEMPTS) throw new Error(first.reason)
        this.pullOwed = false
        return
      } catch (error) {
        if (attempt === PULL_ATTEMPTS) throw error
        await pause(200 * attempt)
      }
    }
  }

  private pullChanges(): Promise<void> {
    this.queuedPull ??= this.exclusive(() => {
      this.queuedPull = undefined
      return this.pull()
    })
    return this.queuedPull
  }

  private saveChanges(): Promise<void> {
    this.queuedSave ??= this.snapshotTaken()
      .then(
        () =>
          this.exclusive(() => {
            this.queuedSave = undefined
            return this.pushUntilSettled()
          }),
        (error: unknown) => {
          this.queuedSave = undefined
          throw error
        },
      )
      .then(
        () => {
          this.saveFailure = null
        },
        (error: unknown) => {
          this.saveFailure = messageOf(error)
          throw error
        },
      )
    return this.queuedSave
  }

  private snapshotTaken(): Promise<void> {
    this.snapshotting ??= this.context()
      .then(takeSnapshot)
      .finally(() => {
        this.snapshotting = undefined
      })
    return this.snapshotting
  }

  private async push(): Promise<boolean> {
    const startedAt = performance.now()
    const context = await this.context()
    const stuck = await recoverAsides(context)
    const awaitingRecovery = new Set(stuck.map(({ path }) => path))
    const pushed = await pushFolder({ ...context, awaitingRecovery })
    const problems = [...stuck, ...pushed.problems]
    this.pushProblems = problems
    this.lastPassMs = performance.now() - startedAt
    const first = problems[0]
    if (first !== undefined) throw new Error(`${first.path}: ${first.reason}`)
    this.retries = 0
    return pushed.unsettled
  }

  private async pushUntilSettled(): Promise<void> {
    for (let pass = 0; pass < 3; pass += 1) {
      if (!(await this.push())) return
      await pause(SETTLE_MS)
    }
    this.schedule(DEBOUNCE_MS)
  }

  private schedule(delayMs: number): void {
    if (this.stopped || this.target === undefined) return
    const dueAt = performance.now() + delayMs
    if (this.timer !== undefined && this.timer.dueAt <= dueAt) return
    clearTimeout(this.timer?.handle)
    const handle = setTimeout(() => {
      this.timer = undefined
      void this.backgroundPass().catch((error: unknown) => {
        console.error(`atlas-daemon folder sync failed: ${messageOf(error)}`)
        this.retries += 1
        this.schedule(Math.min(RETRY_MAX_MS, RETRY_MS * 2 ** (this.retries - 1)))
      })
    }, delayMs)
    this.timer = { handle, dueAt }
  }

  private async backgroundPass(): Promise<void> {
    if (this.pullOwed) await this.pullChanges()
    await this.saveChanges()
  }

  private async report(args: {
    root: string
    pulled: boolean
    failure: string | null
    saveFailure: string | null
  }): Promise<FolderSyncResult> {
    const { saveFailure } = args
    const { files, links } = await scanFolder(args.root)
    const linkProblems = links.map((path) => ({ path, reason: 'a symbolic link is not saved' }))
    return {
      pulled: args.pulled,
      failure: args.failure,
      conflicts: [...files.keys()].flatMap((path) => conflictOf(path) ?? []),
      unsaved: [...linkProblems, ...this.pullProblems, ...this.unsavedOf({ files, saveFailure })],
      notes: await this.notesFromElsewhere(args.root),
    }
  }

  private unsavedOf(args: {
    files: ReadonlyMap<string, { stamp: string }>
    saveFailure: string | null
  }): readonly FolderProblem[] {
    const { files, saveFailure } = args
    if (saveFailure === null) return []
    const held = this.baseline?.held
    const reasons = new Map(this.pushProblems.map(({ path, reason }) => [path, reason]))
    const changed = [...files].filter(([path, file]) => held?.get(path)?.stamp !== file.stamp)
    const gone = (held?.paths() ?? []).filter((path) => !files.has(path))
    return [...changed.map(([path]) => path), ...gone].map((path) => ({
      path,
      reason: reasons.get(path) ?? saveFailure,
    }))
  }

  private async notesFromElsewhere(root: string): Promise<string | null> {
    const entry = this.baseline?.held.get(FOLDER_NOTES_FILE)
    if (entry?.fromElsewhere !== true) return null
    const local = await hashFile({ root, path: FOLDER_NOTES_FILE })
    if (local?.md5 !== entry.etag) return null
    return await bodyOf({ root, path: FOLDER_NOTES_FILE }).slice(0, FOLDER_NOTES_MAX_BYTES).text()
  }
}
