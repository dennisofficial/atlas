import { FileChangeCounter, type Event, type RecordEvent, type ThreadId } from '@dltech/atlas-core'
import { logFieldsOf } from '@dltech/atlas-observability'
import type { ChildRunArgs } from './child-record'

export function countEdits(args: {
  counter: FileChangeCounter
  events: readonly (RecordEvent | Event)[]
}): boolean {
  let changed = false
  for (const event of args.events) {
    if (event.type !== 'tool-result') continue
    const output = event.output
    if (typeof output !== 'object' || output === null || !('diff' in output)) continue
    if (typeof output.diff === 'string' && args.counter.add(output.diff)) changed = true
  }
  return changed
}

export class ChildFiles {
  private readonly counter = new FileChangeCounter()

  totals() {
    return this.counter.totals()
  }

  restore(events: readonly RecordEvent[]): void {
    countEdits({ counter: this.counter, events })
  }

  committed(args: { events: readonly Event[]; child: ChildRunArgs; agentId: ThreadId }): void {
    if (!countEdits({ counter: this.counter, events: args.events })) return
    const filesChanged = this.totals()
    if (filesChanged === null) return
    const { child, agentId } = args
    child.parentRecord
      .append({
        threadId: child.parentThreadId,
        runId: child.deps.ids.nextRunId(),
        drafts: [{ type: 'agent-files-changed', agentId, filesChanged }],
      })
      .catch((error: unknown) => {
        child.deps.log?.error({
          source: 'holder.crew',
          message: `could not report file changes for ${agentId}`,
          ...logFieldsOf({ error }),
        })
      })
  }
}
