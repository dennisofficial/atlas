import { writeFileSync } from 'node:fs'

import { heapStats } from 'bun:jsc'

import type { HopLog } from './rig-hops'

const LAG_TICK_MS = 100

export type ProbeStats = {
  at: number
  rss: number
  heapUsed: number
  heapTotal: number
  external: number
  arrayBuffers: number
  heapSize: number
  heapCapacity: number
  extraMemorySize: number
  objectCount: number
  objectTypeCounts: Record<string, number>
  lagDelaysMs: number[]
}

const startLagSampler = (): { drain(): number[] } => {
  let delays: number[] = []
  let expected = performance.now() + LAG_TICK_MS
  setInterval(() => {
    const now = performance.now()
    delays.push(Math.max(0, now - expected))
    expected = now + LAG_TICK_MS
  }, LAG_TICK_MS)
  return {
    drain() {
      const drained = delays
      delays = []
      return drained
    },
  }
}

const statsOf = (lagDelaysMs: number[]): ProbeStats => {
  const usage = process.memoryUsage()
  const heap = heapStats()
  return {
    at: Date.now(),
    rss: usage.rss,
    heapUsed: usage.heapUsed,
    heapTotal: usage.heapTotal,
    external: usage.external,
    arrayBuffers: usage.arrayBuffers,
    heapSize: heap.heapSize,
    heapCapacity: heap.heapCapacity,
    extraMemorySize: heap.extraMemorySize,
    objectCount: heap.objectCount,
    objectTypeCounts: heap.objectTypeCounts,
    lagDelaysMs,
  }
}

export const startHostProbe = (args: { port: number; hops: HopLog }): void => {
  const sampler = startLagSampler()
  Bun.serve({
    port: args.port,
    hostname: '127.0.0.1',
    fetch(request) {
      const url = new URL(request.url)
      if (url.pathname === '/healthz') return new Response('ok')
      if (url.pathname === '/stats') {
        if (url.searchParams.get('gc') === '1') Bun.gc(true)
        return Response.json(statsOf(sampler.drain()))
      }
      if (url.pathname === '/hops') return Response.json(args.hops.drain())
      if (url.pathname === '/snapshot') {
        const path = url.searchParams.get('path')
        if (path === null) return new Response('path is required', { status: 400 })
        Bun.gc(true)
        writeFileSync(path, Bun.generateHeapSnapshot('v8'))
        return new Response(path)
      }
      return new Response('not found', { status: 404 })
    },
  })
}
