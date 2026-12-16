import { EAgentStatus } from '../lifecycle'
import type { DiscoveredThread, ObservableRuntime } from '../runtime'
import { RUNTIME_TABLE } from './schema'
import type { SqlRuntimeDriver } from './sql-runtime'

const DEFAULT_DISCOVERY_LIMIT = 50
const MAX_DISCOVERY_LIMIT = 500

export const discoveryReader =
  (args: {
    driver: SqlRuntimeDriver
    boot: () => Promise<void>
    status: ObservableRuntime['status']
  }): ObservableRuntime['discover'] =>
  async ({ after, limit = DEFAULT_DISCOVERY_LIMIT } = {}) => {
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_DISCOVERY_LIMIT) {
      throw new RangeError(`limit must be an integer from 1 to ${MAX_DISCOVERY_LIMIT}`)
    }
    const { driver, boot, status } = args
    await boot()
    const candidates = `SELECT t.thread_id FROM ${RUNTIME_TABLE.thread} t
    LEFT JOIN ${RUNTIME_TABLE.lease} l ON l.thread_id = t.thread_id
    LEFT JOIN ${RUNTIME_TABLE.lifecycle} m ON m.thread_id = t.thread_id AND m.seq = t.last_seq
    WHERE (l.thread_id IS NULL OR l.expires_at <= ${driver.now})
      AND (m.thread_id IS NULL OR EXISTS (SELECT 1 FROM ${RUNTIME_TABLE.inbox} i
        WHERE i.thread_id = t.thread_id AND i.consumed = 0))
      ${after === undefined ? '' : 'AND t.thread_id > ?'}
    ORDER BY t.thread_id LIMIT ?`
    const rows = await driver.all<{ thread_id: string }>(
      candidates,
      after === undefined ? [limit] : [after, limit],
    )
    const threads: DiscoveredThread[] = []
    for (const { thread_id: threadId } of rows) {
      const current = await status(threadId)
      if (current.status === EAgentStatus.Recoverable) threads.push({ threadId, status: current })
    }
    return rows.length < limit ? { threads } : { threads, next: rows.at(-1)?.thread_id }
  }
