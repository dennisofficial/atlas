import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { FaultRig, HostProcess } from '../../src/agent/testing/fault-rig'
import { EBenchPlugins, pluginKnobsOf } from './plugins'
import { waitForProbe } from './probe-client'
import type { BenchSession } from './sessions'
import { awaitTurnEnd, postTurn } from './turns'

const WARM_TIMEOUT_MS = 180_000
const EXIT_TIMEOUT_MS = 60_000
const RELEASE_TIMEOUT_MS = 60_000

export type Workspace = { dir: string; remove(): void }

export const createWorkspace = (): Workspace => {
  const dir = mkdtempSync(join(tmpdir(), 'atlas-host-bench-workspace-'))
  return { dir, remove: () => rmSync(dir, { recursive: true, force: true }) }
}

const stopped = async (host: HostProcess): Promise<void> => {
  host.kill('SIGTERM')
  const exited = await Promise.race([host.exited, Bun.sleep(EXIT_TIMEOUT_MS).then(() => undefined)])
  if (exited !== undefined) return
  host.kill('SIGKILL')
  await host.exited
}

export const waitReleased = async (args: {
  rig: FaultRig
  sessionId: string
  timeoutMs: number
}): Promise<boolean> => {
  const deadline = Date.now() + args.timeoutMs
  while (Date.now() < deadline) {
    const lease = await args.rig.plane.currentLease({ sessionId: args.sessionId })
    if (lease.lease.holderHostId === null) return true
    await Bun.sleep(500)
  }
  return false
}

const releasedAll = async (args: { rig: FaultRig; sessions: readonly BenchSession[] }) => {
  for (const session of args.sessions) {
    const released = await waitReleased({
      rig: args.rig,
      sessionId: session.sessionId,
      timeoutMs: RELEASE_TIMEOUT_MS,
    })
    if (!released) throw new Error(`warm-up did not release ${session.sessionId}`)
  }
}

export const warmUp = async (args: {
  rig: FaultRig
  plugins: EBenchPlugins
  sessions: readonly BenchSession[]
  daemonUrls: Record<string, string>
  workspace: Workspace
  label: string
  port: number
}): Promise<void> => {
  if (args.plugins === EBenchPlugins.None) return
  const first = args.sessions[0]
  if (first === undefined) return
  const host = await args.rig.spawnHost({
    label: args.label,
    daemonUrl: args.daemonUrls[first.sessionId] ?? '',
    daemonUrls: args.daemonUrls,
    workspace: args.workspace.dir,
    scripts: Object.fromEntries(
      args.sessions.map((session) => [session.sessionId, [{ text: 'warmed up', streamMs: 0 }]]),
    ),
    knobs: { probePort: args.port, ...pluginKnobsOf(args.plugins) },
  })
  try {
    await waitForProbe(args.port)
    const posted = await Promise.all(
      args.sessions.map((session) => postTurn({ rig: args.rig, session, text: 'warm up' })),
    )
    await Promise.all(
      posted.map((item) =>
        awaitTurnEnd({ rig: args.rig, posted: item, timeoutMs: WARM_TIMEOUT_MS }),
      ),
    )
  } finally {
    await stopped(host)
  }
  await releasedAll({ rig: args.rig, sessions: args.sessions })
}
