import type { ScriptedModelStep } from '@dltech/atlas-agent/testing'
import type { Pool } from '@dltech/atlas-db'
import { truncateAll } from '@dltech/atlas-db/testing'

import type { FaultRig, HostProcess } from '../../src/agent/testing/fault-rig'
import { createCgroup, ELimit, readCgroup, removeCgroup, type CgroupReading } from './limits'
import {
  fetchHops,
  fetchStats,
  requestSnapshot,
  startPinger,
  startSampler,
  waitForProbe,
  type ProbeStats,
} from './probe-client'
import type { CheckpointSeed } from './checkpoints'
import { pluginKnobsOf, type EBenchPlugins } from './plugins'
import { startFarm, type Farm } from './farm'
import { claimsOf, lastIssueOf, takeoversOf, type RecordClaim } from './claims'
import { stepLapsOf, type StepLaps } from './span-laps'
import { createBenchSession, labelOf, type BenchSession, type SessionSource } from './sessions'
import { awaitTurnEnd, latencyOf, postTurn, type Latency } from './turns'
import { spreadOf, type Spread } from './stats'
import { createWorkspace, waitReleased, warmUp } from './warm-up'

const STREAM_MS = 50
const PANEL_TTL_MS = 6_000
const PANEL_EVERY_MS = 1_500
const TURN_TIMEOUT_MS = 600_000
const RELEASE_TIMEOUT_MS = 120_000

export type RunSpec = {
  scenario: string
  limit: ELimit
  sessions: number
  source: SessionSource
  turns: number
  hold: boolean
  toolCalls: boolean
  releaseAfter: boolean
  snapshotPath: string | undefined
  checkpoint: CheckpointSeed
  plugins: EBenchPlugins
}

export type RunResult = {
  scenario: string
  limit: ELimit
  source: string
  sessions: number
  turns: number
  hold: boolean
  plugins: EBenchPlugins
  eventsPerSession: number
  bytesPerSession: number
  seedMs: number
  baseline: ProbeStats | undefined
  peakRss: number
  peakHeapUsed: number
  settled: ProbeStats | undefined
  released: ProbeStats | undefined
  releasedHeld: number | undefined
  lagMs: Spread
  pingMs: Spread
  pingsFailed: number
  turnMs: Spread
  latencies: Latency[]
  cgroup: CgroupReading | undefined
  hostExit: number | undefined
  claims: RecordClaim[]
  takeovers: Record<string, unknown>[]
  stepLaps?: StepLaps[]
  note: string | undefined
}

export type BenchEnv = { rig: FaultRig; pool: Pool; nextIndex(): number; nextPort(): number }

const scriptOf = (args: { turns: number; toolCalls: boolean; sessionId: string }) => {
  const steps: ScriptedModelStep[] = []
  for (let turn = 1; turn <= args.turns + 2; turn += 1) {
    if (args.toolCalls) {
      steps.push({
        text: 'on it',
        streamMs: STREAM_MS,
        calls: [
          {
            callId: `bench-${args.sessionId}-${turn}`,
            name: 'bash',
            input: {
              description: 'bench',
              command: "echo ok; head -c 4096 /dev/zero | tr '\\0' x",
            },
          },
        ],
      })
    }
    steps.push({ text: `answer ${turn}`, streamMs: STREAM_MS })
  }
  return steps
}

const createSessions = async (args: { env: BenchEnv; spec: RunSpec; run: string }) => {
  const sessions: BenchSession[] = []
  for (let slot = 0; slot < args.spec.sessions; slot += 1) {
    const index = args.env.nextIndex()
    sessions.push(
      await createBenchSession({
        plane: args.env.rig.plane,
        pool: args.env.pool,
        newSession: (sessionId) => args.env.rig.newSession({ sessionId }),
        source: args.spec.source,
        checkpoint: args.spec.checkpoint,
        sessionId: `${args.run}-s${slot}`,
        index,
      }),
    )
  }
  return sessions
}

const exitOf = async (host: HostProcess): Promise<number | undefined> =>
  Promise.race([host.exited, Bun.sleep(50).then(() => undefined)])

export const runOnce = async (args: { env: BenchEnv; spec: RunSpec }): Promise<RunResult> => {
  const { env, spec } = args
  await truncateAll()
  const run = `hm-${spec.scenario}-${Date.now().toString(36)}`
  const seedStart = Date.now()
  const sessions = await createSessions({ env, spec, run })
  const seedMs = Date.now() - seedStart
  const farm: Farm = await startFarm(sessions.map((session) => session.sessionId))
  const workspace = createWorkspace()
  await warmUp({
    rig: env.rig,
    plugins: spec.plugins,
    sessions,
    daemonUrls: farm.urls,
    workspace,
    label: `${run}-warm`,
    port: env.nextPort(),
  }).catch((error: unknown) => {
    farm.stop()
    workspace.remove()
    throw error
  })
  const cgroupDir = createCgroup({ limit: spec.limit, name: run })
  const port = env.nextPort()
  const scripts = Object.fromEntries(
    sessions.map((session) => [
      session.sessionId,
      scriptOf({ turns: spec.turns, toolCalls: spec.toolCalls, sessionId: session.sessionId }),
    ]),
  )
  const first = sessions[0]
  if (first === undefined) throw new Error('a run needs at least one session')
  const beats: { stop(): Promise<void> }[] = []
  const host = await env.rig.spawnHost({
    label: run,
    daemonUrl: farm.urls[first.sessionId] ?? '',
    daemonUrls: farm.urls,
    scripts,
    workspace: workspace.dir,
    knobs: { probePort: port, ...pluginKnobsOf(spec.plugins) },
    ...(cgroupDir === undefined ? {} : { cgroupDir }),
  })
  const note: string[] = []
  const hostGone = host.exited.then((code): never => {
    throw new Error(`the host exited with code ${code}; ${lastIssueOf(host.logs())}`)
  })
  hostGone.catch(() => undefined)
  const result: RunResult = {
    scenario: spec.scenario,
    limit: spec.limit,
    source: labelOf(spec.source),
    sessions: spec.sessions,
    turns: spec.turns,
    hold: spec.hold,
    plugins: spec.plugins,
    eventsPerSession: Math.round(
      sessions.reduce((sum, item) => sum + item.events, 0) / sessions.length,
    ),
    bytesPerSession: Math.round(
      sessions.reduce((sum, item) => sum + item.bytes, 0) / sessions.length,
    ),
    seedMs,
    baseline: undefined,
    peakRss: 0,
    peakHeapUsed: 0,
    settled: undefined,
    released: undefined,
    releasedHeld: undefined,
    lagMs: spreadOf([]),
    pingMs: spreadOf([]),
    pingsFailed: 0,
    turnMs: spreadOf([]),
    latencies: [],
    cgroup: undefined,
    hostExit: undefined,
    claims: [],
    takeovers: [],
    note: undefined,
  }
  try {
    await waitForProbe(port)
    if (spec.hold) {
      for (const session of sessions) {
        beats.push(
          env.rig.panelBeats({
            sessionId: session.sessionId,
            ttlMs: PANEL_TTL_MS,
            everyMs: PANEL_EVERY_MS,
          }),
        )
      }
    }
    result.baseline = await fetchStats({ port, gc: true })
    await fetchHops(port)
    const pinger = startPinger({ port, everyMs: 500 })
    const sampler = startSampler({ port, everyMs: 2_000 })
    for (let turn = 1; turn <= spec.turns; turn += 1) {
      if (!spec.hold && turn > 1) {
        const released = await Promise.all(
          sessions.map((session) =>
            waitReleased({
              rig: env.rig,
              sessionId: session.sessionId,
              timeoutMs: RELEASE_TIMEOUT_MS,
            }),
          ),
        )
        if (released.includes(false)) note.push(`turn ${turn}: a session was not released in time`)
      }
      const posted = await Promise.all(
        sessions.map((session) => postTurn({ rig: env.rig, session, text: `turn ${turn}` })),
      )
      const ended = await Promise.race([
        Promise.all(
          posted.map((item) =>
            awaitTurnEnd({ rig: env.rig, posted: item, timeoutMs: TURN_TIMEOUT_MS }),
          ),
        ),
        hostGone,
      ])
      const hops = await fetchHops(port).catch(() => [])
      posted.forEach((item, slot) => {
        const done = ended[slot]
        if (done !== undefined)
          result.latencies.push(latencyOf({ posted: item, turn, ended: done, hops }))
      })
    }
    const sampled = sampler.stop()
    const pings = pinger.stop()
    result.peakRss = Math.max(0, ...sampled.samples.map((sample) => sample.rss))
    result.peakHeapUsed = Math.max(0, ...sampled.samples.map((sample) => sample.heapUsed))
    result.lagMs = spreadOf(sampled.lagDelaysMs)
    result.pingMs = spreadOf(pings.pingsMs)
    result.pingsFailed = pings.failed
    result.turnMs = spreadOf(result.latencies.map((latency) => latency.endMs))
    result.settled = await fetchStats({ port, gc: true })
    result.peakRss = Math.max(result.peakRss, result.settled.rss)
    if (spec.snapshotPath !== undefined) await requestSnapshot({ port, path: spec.snapshotPath })
    if (spec.releaseAfter) {
      await Promise.all(beats.splice(0).map((beat) => beat.stop()))
      const released = await Promise.all(
        sessions.map((session) =>
          waitReleased({
            rig: env.rig,
            sessionId: session.sessionId,
            timeoutMs: RELEASE_TIMEOUT_MS,
          }),
        ),
      )
      result.releasedHeld = released.filter((done) => !done).length
      await Bun.sleep(5_000)
      result.released = await fetchStats({ port, gc: true })
    }
  } catch (error) {
    note.push(error instanceof Error ? error.message.slice(0, 300) : String(error))
  } finally {
    await Promise.all(beats.map((beat) => beat.stop().catch(() => undefined)))
    result.hostExit = await exitOf(host)
    result.claims = claimsOf(host.logs())
    result.takeovers = takeoversOf(host.logs())
    result.stepLaps = stepLapsOf(host.logs())
    if (cgroupDir !== undefined) result.cgroup = readCgroup(cgroupDir)
    host.kill('SIGKILL')
    await host.exited.catch(() => undefined)
    if (cgroupDir !== undefined) removeCgroup(cgroupDir)
    farm.stop()
    workspace.remove()
  }
  result.note = note.length === 0 ? undefined : note.join('; ')
  return result
}
