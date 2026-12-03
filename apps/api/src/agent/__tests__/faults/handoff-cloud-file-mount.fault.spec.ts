import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { expect } from 'bun:test'

import type { HostKnobs, HostProcess, ReadEvent } from '../../testing/fault-rig'
import {
  describeHandoff,
  POD_EFFECT_WAIT_MS,
  waitUntil,
  type HandoffContext,
} from '../../testing/handoff-suite'

const MOUNT = { path: 'cloud-mount.txt', contents: 'the Cloud file mount contents\n' }

const MOUNT_FILE = 'mounts.json'

const GATE = 'mount-gate'

const KNOBS: HostKnobs = { projectFilesFile: MOUNT_FILE, projectFilesGate: GATE }

const targetOf = (ctx: HandoffContext): string => join(ctx.workspace, MOUNT.path)

const preparedOf = async (ctx: HandoffContext): Promise<readonly ReadEvent[]> =>
  (await ctx.record()).filter((row) => row.type === 'workspace-prepared')

const stagedFilesIn = (directory: string): readonly string[] =>
  readdirSync(directory).filter((name) => /^\.atlas-.*\.tmp$/.test(name))

describeHandoff({
  name: 'a Cloud file mount written during the prepare',
  prompt: 'say hello',
  prepared: false,
  knobs: KNOBS,

  async start(ctx): Promise<HostProcess> {
    execFileSync('git', ['init', '--quiet'], { cwd: ctx.workspace })
    writeFileSync(ctx.path(MOUNT_FILE), JSON.stringify([MOUNT]))
    ctx.path(GATE)
    ctx.path(`${GATE}.entered`)
    const hostA = await ctx.rig.spawnHost({
      label: 'host-a',
      daemonUrl: ctx.daemon.url,
      workspace: ctx.workspace,
      scripts: { [ctx.sessionId]: [{ text: 'host a started the prepare' }] },
      knobs: KNOBS,
    })
    await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
    await ctx.waitFor(`${GATE}.entered`, POD_EFFECT_WAIT_MS)
    return hostA
  },

  async inFlight(ctx) {
    expect(existsSync(targetOf(ctx))).toBe(false)
    expect(await preparedOf(ctx)).toHaveLength(0)
  },

  async release(ctx) {
    writeFileSync(ctx.path(GATE), '1')
  },

  async settled(ctx) {
    await waitUntil({
      what: 'the prepare to report the workspace prepared',
      check: async () => (await preparedOf(ctx)).length === 1,
      timeoutMs: POD_EFFECT_WAIT_MS,
    })
    expect(readFileSync(targetOf(ctx), 'utf8')).toBe(MOUNT.contents)
    expect(stagedFilesIn(dirname(targetOf(ctx)))).toEqual([])
  },

  async runs(ctx) {
    return (await preparedOf(ctx)).length
  },

  podRestart: 'survives',
})
