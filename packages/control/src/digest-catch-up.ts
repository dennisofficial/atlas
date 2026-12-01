import type { PluginViewFold, RecordEvent } from '@dltech/atlas-core'
import type { z } from 'zod'

import type { ControlStorePort } from './port'
import type { StaleDigestView } from './session-digest-view'
import { ensureSessionViewIn, usableState } from './session-view-ops'

export type ViewCatchUpFailure = { sessionId: string; error: unknown }

export type ViewCatchUpParams = {
  store: ControlStorePort
  eventSchema?: z.ZodType<RecordEvent> | undefined
  pluginViews?: readonly PluginViewFold[] | undefined
  onFailure?: ((failure: ViewCatchUpFailure) => void) | undefined
}

export class ViewCatchUpQueue {
  private readonly waiting = new Map<string, StaleDigestView>()
  private working: string | undefined
  private draining: Promise<void> | undefined

  constructor(private readonly params: ViewCatchUpParams) {}

  enqueue(stale: readonly StaleDigestView[]): void {
    for (const view of stale) {
      if (view.sessionId === this.working || this.waiting.has(view.sessionId)) continue
      this.waiting.set(view.sessionId, view)
    }
    if (this.draining === undefined && this.waiting.size > 0) {
      this.draining = this.drain()
    }
  }

  idle(): Promise<void> {
    return this.draining ?? Promise.resolve()
  }

  private async drain(): Promise<void> {
    for (;;) {
      const next = this.waiting.entries().next()
      if (next.done === true) {
        this.draining = undefined
        return
      }
      const [sessionId, view] = next.value
      this.waiting.delete(sessionId)
      this.working = sessionId
      try {
        await this.catchUp(view)
      } catch (error) {
        this.params.onFailure?.({ sessionId, error })
      } finally {
        this.working = undefined
      }
    }
  }

  private async catchUp(view: StaleDigestView): Promise<void> {
    const { store, eventSchema, pluginViews } = this.params
    await store.transact(async (tx) => {
      const thread = await tx.lockThread(view.threadId)
      if (thread === undefined) return
      const stored = await tx.readSessionView(view.sessionId)
      const current =
        stored?.threadId === view.threadId ? usableState({ view: stored, pluginViews }) : undefined
      if (current !== undefined && current.at >= thread.headSeq) {
        await tx.announce({ sessionId: view.sessionId })
        return
      }
      await ensureSessionViewIn({
        tx,
        sessionId: view.sessionId,
        threadId: view.threadId,
        eventSchema,
        pluginViews,
      })
      await tx.announce({ sessionId: view.sessionId })
    })
  }
}
