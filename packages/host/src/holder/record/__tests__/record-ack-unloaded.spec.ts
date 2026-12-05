import { describe, expect, it } from 'bun:test'

import { LogPort, type LogEntry } from '@dltech/atlas-observability'

import { startFakePod } from '../../../calls/__tests__/fake-pod'
import { ackRecordedDaemonResults } from '../record-commit'
import type { RecordCache } from '../record-cache'

class CollectingLog extends LogPort {
  readonly entries: LogEntry[] = []
  record(entry: LogEntry): void {
    this.entries.push(entry)
  }
}

describe('acking the daemon scopes a claimed record already settled', () => {
  it('logs and stops when the record never loads', async () => {
    const pod = await startFakePod()
    const log = new CollectingLog()
    const unloaded: Pick<RecordCache, 'whenLoaded'> = {
      whenLoaded: () => Promise.reject(new Error('database gone')),
    }

    await ackRecordedDaemonResults({
      cache: unloaded as RecordCache,
      daemonTools: new Set(['bash']),
      remoteCalls: pod.calls,
      log,
    })
    pod.calls.close()

    expect(log.entries.map((entry) => entry.source)).toEqual(['holder.record'])
  })
})
