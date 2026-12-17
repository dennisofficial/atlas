import type { HostTimers } from '@dltech/atlas-host'
import { logFieldsOf, type LogPort } from '@dltech/atlas-observability'
import type { PromptMark } from '@dltech/atlas-core'
import type { SessionChange, SessionViewOutput, StreamServerMessage } from '@dltech/atlas-protocol'

import { EChangeScope, scopeOfChange } from './change-scope'
import { promptsFrameOf } from './prompts-frame'
import { viewFrameOf } from './view-frame'

export const VIEW_COALESCE_MS = 250

export type SessionViewPart = {
  at: number
  view: SessionViewOutput
  prompts: readonly PromptMark[]
}

export type ViewReader = (args: { sessionId: string; threadId: string }) => Promise<SessionViewPart>

export type ViewWatcher = {
  readonly id: string
  readonly sessionId: string
  readonly threadId: string | undefined
  readonly protocolVersion: number
  send(message: StreamServerMessage): void
}

type Delivered = { view?: string | undefined; prompts?: string | undefined }

type Entry = {
  threadId: string
  watchers: Map<ViewWatcher, Delivered>
  last: SessionViewPart | undefined
  running: boolean
  dirty: boolean
  lastRunAt: number | undefined
  timer: unknown
}

export class SessionViews {
  private readonly entries = new Map<string, Entry>()
  private readonly reads = new Set<Promise<void>>()
  private closed = false

  constructor(
    private readonly args: {
      read: ViewReader
      timers: HostTimers
      log: LogPort | undefined
      onLiveness?: (args: { sessionId: string; live: boolean }) => void
      onEmpty?: (sessionId: string) => void
    },
  ) {}

  add(watcher: ViewWatcher): void {
    const { threadId } = watcher
    if (threadId === undefined) return
    const existing = this.entries.get(watcher.sessionId)
    const entry = existing ?? this.created({ sessionId: watcher.sessionId, threadId })
    entry.watchers.set(watcher, {})
    if (existing === undefined) {
      this.request({ sessionId: watcher.sessionId, entry })
      return
    }
    if (entry.last !== undefined) this.deliver({ watcher, entry, part: entry.last })
  }

  remove(watcher: ViewWatcher): void {
    const entry = this.entries.get(watcher.sessionId)
    if (entry === undefined) return
    entry.watchers.delete(watcher)
    if (entry.watchers.size > 0) return
    if (entry.timer !== undefined) this.args.timers.clearTimeout(entry.timer)
    this.entries.delete(watcher.sessionId)
    this.args.onEmpty?.(watcher.sessionId)
  }

  handleChange(change: SessionChange): void {
    const entry = this.entries.get(change.sessionId)
    if (entry === undefined) return
    if (scopeOfChange(change) === EChangeScope.None) return
    if (change.threadId !== undefined && change.threadId !== entry.threadId) return
    if (
      change.headSeq !== undefined &&
      entry.last !== undefined &&
      change.headSeq < entry.last.at
    ) {
      return
    }
    this.request({ sessionId: change.sessionId, entry })
  }

  handleHead(args: { sessionId: string; headSeq: number }): void {
    const entry = this.entries.get(args.sessionId)
    if (entry === undefined) return
    if (entry.last !== undefined && entry.last.at >= args.headSeq) return
    this.request({ sessionId: args.sessionId, entry })
  }

  recheck(sessionId: string): void {
    const entry = this.entries.get(sessionId)
    if (entry !== undefined) this.request({ sessionId, entry })
  }

  refreshAll(): void {
    for (const [sessionId, entry] of this.entries) this.request({ sessionId, entry })
  }

  async close(): Promise<void> {
    this.closed = true
    for (const [sessionId, entry] of this.entries) {
      if (entry.timer !== undefined) this.args.timers.clearTimeout(entry.timer)
      this.args.onEmpty?.(sessionId)
    }
    this.entries.clear()
    await Promise.all([...this.reads])
  }

  private created(args: { sessionId: string; threadId: string }): Entry {
    const entry: Entry = {
      threadId: args.threadId,
      watchers: new Map(),
      last: undefined,
      running: false,
      dirty: false,
      lastRunAt: undefined,
      timer: undefined,
    }
    this.entries.set(args.sessionId, entry)
    return entry
  }

  private request(args: { sessionId: string; entry: Entry }): void {
    if (this.closed) return
    const { entry } = args
    if (entry.running) {
      entry.dirty = true
      return
    }
    if (entry.timer !== undefined) return
    const { timers } = this.args
    const dueIn =
      entry.lastRunAt === undefined ? 0 : entry.lastRunAt + VIEW_COALESCE_MS - timers.now()
    if (dueIn <= 0) {
      this.start(args)
      return
    }
    entry.timer = timers.setTimeout(() => {
      entry.timer = undefined
      this.start(args)
    }, dueIn)
  }

  private start(args: { sessionId: string; entry: Entry }): void {
    const read = this.run(args)
    this.reads.add(read)
    const settle = (): void => {
      this.reads.delete(read)
    }
    read.then(settle, settle)
  }

  private async run(args: { sessionId: string; entry: Entry }): Promise<void> {
    const { sessionId, entry } = args
    entry.running = true
    entry.dirty = false
    entry.lastRunAt = this.args.timers.now()
    try {
      const part = await this.args.read({ sessionId, threadId: entry.threadId })
      if (this.entries.get(sessionId) !== entry) return
      entry.last = part
      for (const watcher of [...entry.watchers.keys()]) this.deliver({ watcher, entry, part })
      this.args.onLiveness?.({ sessionId, live: part.view.status.lease.live })
    } catch (error) {
      this.args.log?.error({
        source: 'stream',
        message: `status view read failed for ${sessionId}`,
        ...logFieldsOf({ error }),
      })
    } finally {
      entry.running = false
      if (entry.dirty && this.entries.get(sessionId) === entry) this.request(args)
    }
  }

  private deliver(args: { watcher: ViewWatcher; entry: Entry; part: SessionViewPart }): void {
    const { watcher, entry, part } = args
    const held = entry.watchers.get(watcher) ?? {}
    const delivered = this.sendView({ watcher, part, held })
    entry.watchers.set(watcher, this.sendPrompts({ watcher, part, held: delivered }))
  }

  private sendView(args: {
    watcher: ViewWatcher
    part: SessionViewPart
    held: Delivered
  }): Delivered {
    const frame = viewFrameOf({
      id: args.watcher.id,
      protocolVersion: args.watcher.protocolVersion,
      view: args.part.view,
    })
    const signature = JSON.stringify(frame)
    if (args.held.view === signature) return args.held
    args.watcher.send(frame)
    return { ...args.held, view: signature }
  }

  private sendPrompts(args: {
    watcher: ViewWatcher
    part: SessionViewPart
    held: Delivered
  }): Delivered {
    const frame = promptsFrameOf({
      id: args.watcher.id,
      protocolVersion: args.watcher.protocolVersion,
      prompts: args.part.prompts,
    })
    if (frame === undefined) return args.held
    const signature = JSON.stringify(frame)
    if (args.held.prompts === signature) return args.held
    args.watcher.send(frame)
    return { ...args.held, prompts: signature }
  }
}
