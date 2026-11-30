import { describe, expect, it } from 'bun:test'
import { LogPort, type LogEntry } from '@dltech/atlas-observability'

import { MEMORY_GAUGE_EVERY_MS, ProcessMemoryGauge, readProcessMemory } from '../memory-gauge'

class CollectingLog extends LogPort {
  readonly entries: LogEntry[] = []
  record(entry: LogEntry): void {
    this.entries.push(entry)
  }
}

const MB = 1024 * 1024

describe('ProcessMemoryGauge', () => {
  it('logs process memory and the held session count on every tick until shutdown', () => {
    const log = new CollectingLog()
    let tick: (() => void) | undefined
    let scheduledMs: number | undefined
    let stopped = false
    const gauge = new ProcessMemoryGauge({
      log,
      heldSessions: () => 3,
      read: () => ({
        rss: 1800 * MB,
        heapUsed: 900 * MB,
        heapSize: 1200 * MB,
        objects: 4_000_000,
        external: 40 * MB,
      }),
      every: (args) => {
        scheduledMs = args.ms
        tick = args.tick
        return () => {
          stopped = true
        }
      },
    })

    gauge.onApplicationBootstrap()
    tick?.()
    gauge.onApplicationShutdown()

    expect(scheduledMs).toBe(MEMORY_GAUGE_EVERY_MS)
    expect(stopped).toBe(true)
    expect(log.entries).toHaveLength(1)
    expect(log.entries[0]).toMatchObject({
      severity: 'info',
      source: 'process.memory',
      data: {
        rssMb: 1800,
        heapUsedMb: 900,
        heapSizeMb: 1200,
        externalMb: 40,
        objects: 4_000_000,
        heldSessions: 3,
      },
    })
  })

  it('reads real numbers from the running process', () => {
    const reading = readProcessMemory()

    expect(reading.rss).toBeGreaterThan(0)
    expect(reading.heapSize).toBeGreaterThan(0)
    expect(reading.objects).toBeGreaterThan(0)
  })
})
