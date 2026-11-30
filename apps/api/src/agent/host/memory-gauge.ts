import type { OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common'
import { heapStats } from 'bun:jsc'
import type { LogPort } from '@dltech/atlas-observability'

export const MEMORY_GAUGE_EVERY_MS = 60_000

const MB = 1024 * 1024

export type MemoryReading = {
  rss: number
  heapUsed: number
  heapSize: number
  objects: number
  external: number
}

export const readProcessMemory = (): MemoryReading => {
  const usage = process.memoryUsage()
  const heap = heapStats()
  return {
    rss: usage.rss,
    heapUsed: usage.heapUsed,
    heapSize: heap.heapSize,
    objects: heap.objectCount,
    external: usage.external,
  }
}

const megabytes = (bytes: number): number => Math.round(bytes / MB)

export class ProcessMemoryGauge implements OnApplicationBootstrap, OnApplicationShutdown {
  private stop: (() => void) | undefined

  constructor(
    private readonly args: {
      log: LogPort
      heldSessions(): number
      read?: (() => MemoryReading) | undefined
      every?: ((args: { ms: number; tick: () => void }) => () => void) | undefined
    },
  ) {}

  onApplicationBootstrap(): void {
    const every =
      this.args.every ??
      (({ ms, tick }) => {
        const timer = setInterval(tick, ms)
        timer.unref()
        return () => clearInterval(timer)
      })
    this.stop = every({ ms: MEMORY_GAUGE_EVERY_MS, tick: () => this.sample() })
  }

  onApplicationShutdown(): void {
    this.stop?.()
    this.stop = undefined
  }

  sample(): void {
    const reading = (this.args.read ?? readProcessMemory)()
    this.args.log.info({
      source: 'process.memory',
      message: 'process memory',
      data: {
        rssMb: megabytes(reading.rss),
        heapUsedMb: megabytes(reading.heapUsed),
        heapSizeMb: megabytes(reading.heapSize),
        externalMb: megabytes(reading.external),
        objects: reading.objects,
        heldSessions: this.args.heldSessions(),
      },
    })
  }
}
