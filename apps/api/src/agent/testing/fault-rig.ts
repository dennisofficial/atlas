import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { ScriptedModelStep } from '@dltech/atlas-agent/testing'
import { ControlPlane } from '@dltech/atlas-control'
import { startHoldUntil } from '@dltech/atlas-core'
import { PostgresControlStore } from '@dltech/atlas-control/postgres'
import { createDb, createPool, type Pool } from '@dltech/atlas-db'
import { FaultProxy } from '@dltech/atlas-host/testing'

import { controlEventSchema } from '../registered-plugins'
import { createRedisLiveFrames } from '../bus/redis-live-frames'
import { waitClaimedBy } from './rig-claim-wait'
import { seedSession, type NewSessionArgs } from './rig-seed'
import type { HostKnobs, HostProcess, PanelBeats, ReadEvent } from './rig-types'
import { killProcessesUnder, startDaemon, type RigDaemon } from './rig-daemon'
import { hostBundleOf } from './rig-host-bundle'
import { collectLines, hostCommandOf } from './rig-process'
import { hostEnv, RIG_SECRET } from './rig-host-env'
import { proxiedDatabaseUrl, startOwnDaemonProxy } from './rig-proxies'
import { rigSandboxHomeOf } from './rig-sandbox-home'

export type { RigDaemon } from './rig-daemon'
export type { HostKnobs, HostProcess, PanelBeats, ReadEvent } from './rig-types'

const hostEntry = join(import.meta.dir, 'host-process.ts')

export { RIG_SECRET }

export type FaultRig = {
  plane: ControlPlane
  sandboxHomeOf(sessionId: string): string
  dbProxy: FaultProxy
  newSession(args: NewSessionArgs): Promise<string>
  wake(sessionId: string): Promise<void>
  wakePod(sessionId: string): Promise<void>
  claim(args: { sessionId: string; label: string; timeoutMs?: number }): Promise<void>
  waitHeldBy(args: { sessionId: string; label: string; timeoutMs?: number }): Promise<void>
  labelOf(hostId: number | null): Promise<string | undefined>
  waitForSeq(args: {
    threadId: string
    want: (events: readonly ReadEvent[]) => boolean
    timeoutMs?: number
  }): Promise<ReadEvent[]>
  /** ends the leases a dead host left on the session's MCP tasks, and tells whose they were */
  endMcpTaskLeases(sessionId: string): Promise<{ owner: string; leftMs: number }[]>
  panelBeats(args: { sessionId: string; ttlMs: number; everyMs: number }): PanelBeats
  spawnDaemonFor(args: { sessionId: string }): Promise<RigDaemon>
  spawnHost(args: {
    label: string
    daemonUrl: string
    daemonUrls?: Record<string, string>
    daemonUrlFile?: string
    scripts: Record<string, ScriptedModelStep[]>
    knobs?: HostKnobs
    dbProxy?: 'shared' | 'own'
    daemonProxy?: 'shared' | 'own'
    redisUrl?: string
    firstChunkFile?: string
    directPresence?: boolean
    workspace?: string
    setupScript?: string
    cgroupDir?: string
  }): Promise<HostProcess>
  stop(): Promise<void>
}

export const startRig = async (args: {
  databaseUrl: string
  redisUrl: string
  setupScript?: string
  /** loads each host from its source files, as production does, instead of from one bundle */
  hostFromSource?: boolean
}): Promise<FaultRig> => {
  const target = new URL(args.databaseUrl)
  const dbProxy = await FaultProxy.start({
    target: { host: target.hostname, port: Number(target.port) },
  })
  const pool: Pool = createPool(args.databaseUrl)
  const store = new PostgresControlStore(createDb(pool))
  const plane = new ControlPlane({ store, eventSchema: controlEventSchema })
  const sandboxHomeParent = mkdtempSync(join(tmpdir(), 'atlas-fault-rig-sandbox-home-'))
  const closers: (() => Promise<void>)[] = [
    async () => rmSync(sandboxHomeParent, { recursive: true, force: true }),
  ]
  const hostsByLabel = new Map<string, HostProcess>()
  const labelOf = async (hostId: number | null): Promise<string | undefined> => {
    if (hostId === null) return undefined
    const result = await pool.query<{ label: string }>(
      'SELECT "label" FROM "public"."Host" WHERE "id" = $1',
      [hostId],
    )
    return result.rows[0]?.label
  }

  return {
    plane,
    sandboxHomeOf: (sessionId) => rigSandboxHomeOf({ parent: sandboxHomeParent, sessionId }),
    dbProxy,
    labelOf,

    newSession(session) {
      return seedSession({ store, ...session, prepared: session.prepared !== false })
    },

    async wake(sessionId) {
      await plane.wake({ sessionIds: [sessionId] })
    },

    async wakePod(sessionId) {
      await plane.revoke({
        sessionId,
        wantsHolder: true,
        holdUntil: startHoldUntil({ now: Date.now() }),
      })
    },

    claim({ sessionId, label, timeoutMs }) {
      return waitClaimedBy({
        plane,
        labelOf,
        host: hostsByLabel.get(label),
        sessionId,
        label,
        timeoutMs: timeoutMs ?? 15_000,
        wake: true,
      })
    },

    waitHeldBy({ sessionId, label, timeoutMs }) {
      return waitClaimedBy({
        plane,
        labelOf,
        host: hostsByLabel.get(label),
        sessionId,
        label,
        timeoutMs: timeoutMs ?? 15_000,
        wake: false,
      })
    },

    async waitForSeq({ threadId, want, timeoutMs }) {
      const deadline = Date.now() + (timeoutMs ?? 30_000)
      let last: ReadEvent[] = []
      while (Date.now() < deadline) {
        const page = await plane.readEvents({ threadId, afterSeq: 0, limit: 1_000, visible: true })
        last = page.events.map((row) => ({ seq: row.seq, type: row.type, event: row }))
        if (want(last)) return last
        await new Promise((resolve) => setTimeout(resolve, 150))
      }
      throw new Error(
        `timed out; last events: ${last.map((row) => `${row.seq}:${row.type}`).join(', ')}`,
      )
    },

    async endMcpTaskLeases(sessionId) {
      const ended = await pool.query<{ owner: string; until: Date }>(
        `WITH held AS (SELECT * FROM "public"."McpTask" WHERE "sessionId" = $1 AND "leaseUntil" IS NOT NULL)
         UPDATE "public"."McpTask" task SET "leaseUntil" = now() - interval '1 second'
         FROM held WHERE task."id" = held."id" RETURNING held."leaseOwner" AS owner, held."leaseUntil" AS until`,
        [sessionId],
      )
      return ended.rows.map((row) => ({ owner: row.owner, leftMs: +row.until - Date.now() }))
    },

    panelBeats({ sessionId, ttlMs, everyMs }) {
      const frames = createRedisLiveFrames({ url: args.redisUrl })
      const beat = (): void => {
        void frames.hold({ sessionId, ttlMs }).catch(() => undefined)
      }
      beat()
      const timer = setInterval(beat, everyMs)
      return {
        async stop() {
          clearInterval(timer)
          await frames.close()
        },
      }
    },

    async spawnDaemonFor({ sessionId }) {
      const daemon = await startDaemon({ sandboxSessionId: sessionId, secret: RIG_SECRET })
      closers.push(daemon.stop)
      return daemon
    },

    async spawnHost({
      label,
      daemonUrl,
      daemonUrls,
      daemonUrlFile,
      scripts,
      knobs,
      dbProxy: dbProxyMode,
      daemonProxy: daemonProxyMode,
      redisUrl,
      firstChunkFile,
      directPresence,
      workspace: sharedWorkspace,
      setupScript,
      cgroupDir,
    }) {
      const dir = mkdtempSync(join(tmpdir(), `atlas-fault-rig-host-${label}-`))
      closers.push(async () => {
        rmSync(dir, { recursive: true, force: true })
      })
      // a second host that takes the session over sees the same workspace the first one used
      const workspace = sharedWorkspace ?? join(dir, 'workspace')
      mkdirSync(workspace, { recursive: true })
      closers.push(async () => {
        killProcessesUnder(workspace)
      })
      const scriptFile = join(dir, 'scripts.json')
      writeFileSync(scriptFile, JSON.stringify(scripts))
      let ownProxy: FaultProxy | undefined
      if (dbProxyMode === 'own') {
        ownProxy = await FaultProxy.start({
          target: { host: '127.0.0.1', port: dbProxy.port },
        })
        const stopping = ownProxy
        closers.push(() => stopping.stop())
      }
      const ownDaemon =
        daemonProxyMode === 'own' ? await startOwnDaemonProxy({ daemonUrl }) : undefined
      if (ownDaemon !== undefined) closers.push(async () => ownDaemon.proxy.stop())
      const databaseUrl = (): string => {
        if (ownProxy === undefined) {
          return proxiedDatabaseUrl({ databaseUrl: args.databaseUrl, port: dbProxy.port })
        }
        const url = new URL(args.databaseUrl)
        url.hostname = '127.0.0.1'
        url.port = String(ownProxy.port)
        return url.toString()
      }
      const bundle = args.hostFromSource === true ? undefined : await hostBundleOf(hostEntry)
      const child = Bun.spawn({
        cmd: hostCommandOf({ entry: hostEntry, bundle, cgroupDir }),
        env: {
          ...process.env,
          ...hostEnv({
            home: join(dir, 'atlas-home'),
            sandboxHomeParent,
            databaseUrl: databaseUrl(),
            directUrl: args.databaseUrl,
            presenceUrl:
              ownProxy === undefined || directPresence === true ? args.databaseUrl : databaseUrl(),
            redisUrl: redisUrl ?? args.redisUrl,
            label,
            daemonUrl: ownDaemon?.url ?? daemonUrl,
            daemonUrls,
            daemonUrlFile,
            scriptFile,
            workspace,
            knobs,
            firstChunkFile,
            setupScript: setupScript ?? args.setupScript,
          }),
        },
        stdin: 'ignore',
        stdout: 'pipe',
        stderr: 'pipe',
      })
      const lines: string[] = []
      collectLines(child.stdout, lines)
      collectLines(child.stderr, lines)
      closers.push(async () => {
        child.kill('SIGKILL')
        await child.exited.catch(() => undefined)
      })
      const host: HostProcess = {
        label,
        ...(ownProxy === undefined ? {} : { dbProxy: ownProxy }),
        ...(ownDaemon === undefined ? {} : { daemonProxy: ownDaemon.proxy }),
        kill(signal) {
          child.kill(signal)
        },
        pause() {
          child.kill('SIGSTOP')
        },
        resume() {
          child.kill('SIGCONT')
        },
        exited: child.exited,
        logs: () => [...lines],
      }
      hostsByLabel.set(label, host)
      return host
    },

    async stop() {
      for (const closer of closers.splice(0).reverse()) {
        await closer().catch(() => undefined)
      }
      await pool.end()
      await dbProxy.stop()
    },
  }
}
