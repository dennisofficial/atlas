import type { Hop } from '../../src/agent/testing/rig-hops'
import type { ProbeStats } from '../../src/agent/testing/rig-probe'

export type { Hop, ProbeStats }

const FETCH_TIMEOUT_MS = 60_000

const getJson = async <T>(url: string): Promise<T> => {
  const response = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
  return (await response.json()) as T
}

export const baseUrlOf = (port: number): string => `http://127.0.0.1:${port}`

export const fetchStats = (args: { port: number; gc: boolean }): Promise<ProbeStats> =>
  getJson(`${baseUrlOf(args.port)}/stats${args.gc ? '?gc=1' : ''}`)

export const fetchHops = (port: number): Promise<Hop[]> => getJson(`${baseUrlOf(port)}/hops`)

export const requestSnapshot = async (args: { port: number; path: string }): Promise<void> => {
  const url = `${baseUrlOf(args.port)}/snapshot?path=${encodeURIComponent(args.path)}`
  await fetch(url, { signal: AbortSignal.timeout(600_000) })
}

export const waitForProbe = async (port: number): Promise<void> => {
  const deadline = Date.now() + 90_000
  while (Date.now() < deadline) {
    const reached = await fetch(`${baseUrlOf(port)}/healthz`, {
      signal: AbortSignal.timeout(2_000),
    })
      .then((response) => response.ok)
      .catch(() => false)
    if (reached) return
    await Bun.sleep(200)
  }
  throw new Error(`host probe on ${port} never answered`)
}

export type Pinger = { stop(): { pingsMs: number[]; failed: number } }

export const startPinger = (args: { port: number; everyMs: number }): Pinger => {
  const pingsMs: number[] = []
  let failed = 0
  let running = true
  void (async () => {
    while (running) {
      const started = performance.now()
      const ok = await fetch(`${baseUrlOf(args.port)}/healthz`, {
        signal: AbortSignal.timeout(30_000),
      })
        .then((response) => response.ok)
        .catch(() => false)
      if (ok) pingsMs.push(performance.now() - started)
      else failed += 1
      await Bun.sleep(args.everyMs)
    }
  })()
  return {
    stop() {
      running = false
      return { pingsMs, failed }
    },
  }
}

export type Sampler = {
  stop(): { samples: ProbeStats[]; lagDelaysMs: number[] }
}

export const startSampler = (args: { port: number; everyMs: number }): Sampler => {
  const samples: ProbeStats[] = []
  const lagDelaysMs: number[] = []
  let running = true
  void (async () => {
    while (running) {
      const stats = await fetchStats({ port: args.port, gc: false }).catch(() => undefined)
      if (stats !== undefined) {
        samples.push({ ...stats, lagDelaysMs: [] })
        lagDelaysMs.push(...stats.lagDelaysMs)
      }
      await Bun.sleep(args.everyMs)
    }
  })()
  return {
    stop() {
      running = false
      return { samples, lagDelaysMs }
    },
  }
}
