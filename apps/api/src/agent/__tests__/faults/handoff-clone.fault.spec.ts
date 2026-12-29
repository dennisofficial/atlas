import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { EWorkspaceStep, EWorkspaceStepState } from '@dltech/atlas-core'
import { expect } from 'bun:test'

import type { HostKnobs, HostProcess, ReadEvent } from '../../testing/fault-rig'
import {
  describeHandoff,
  POD_EFFECT_WAIT_MS,
  waitUntil,
  type HandoffContext,
} from '../../testing/handoff-suite'
import { makeFifo, releaseFifo, waitForFile } from './fault-support'

const KNOBS: HostKnobs = { remoteDir: '../remote' }

const FILE = 'readme.txt'
const CONTENTS = 'cloned across a handoff\n'

const inPodHome = (ctx: HandoffContext, name: string): string => join(ctx.daemon.home, name)

const stagingDirsOf = (ctx: HandoffContext): readonly string[] =>
  readdirSync(dirname(ctx.workspace)).filter((name) => name.startsWith('.atlas-workspace-staging'))

const cloneStatesOf = async (ctx: HandoffContext): Promise<readonly string[]> =>
  (await ctx.record())
    .filter((row) => row.type === 'workspace-step')
    .map((row) => row.event as { step: string; state: string })
    .filter((step) => step.step === EWorkspaceStep.Clone)
    .map((step) => step.state)

const preparedOf = async (ctx: HandoffContext): Promise<readonly ReadEvent[]> =>
  (await ctx.record()).filter((row) => row.type === 'workspace-prepared')

const seedRemote = (ctx: HandoffContext): void => {
  const remote = join(ctx.workspace, KNOBS.remoteDir ?? '')
  mkdirSync(remote)
  writeFileSync(join(remote, FILE), CONTENTS)
  const git = (...args: string[]) => execFileSync('git', args, { cwd: remote })
  git('init', '--quiet', '--initial-branch=main')
  git('config', 'uploadpack.allowFilter', 'true')
  git('add', '.')
  git('-c', 'user.name=rig', '-c', 'user.email=rig@test', 'commit', '--quiet', '-m', 'first')
}

const holdTheFirstPack = (ctx: HandoffContext): void => {
  makeFifo({ path: inPodHome(ctx, 'gate') })
  const hook = inPodHome(ctx, 'pack-hook.sh')
  writeFileSync(
    hook,
    [
      '#!/bin/sh',
      `cd "${ctx.daemon.home}"`,
      'if mkdir held 2>/dev/null; then cat gate >/dev/null; fi',
      `cd "$OLDPWD"`,
      'exec "$@"',
    ].join('\n'),
    { mode: 0o755 },
  )
  writeFileSync(inPodHome(ctx, '.gitconfig'), `[uploadpack]\n\tpackObjectsHook = ${hook}\n`)
}

describeHandoff({
  name: 'a repository clone that is still fetching',
  prompt: 'say hello',
  prepared: false,
  knobs: KNOBS,

  async start(ctx): Promise<HostProcess> {
    seedRemote(ctx)
    holdTheFirstPack(ctx)
    const hostA = await ctx.rig.spawnHost({
      label: 'host-a',
      daemonUrl: ctx.daemon.url,
      workspace: ctx.workspace,
      scripts: { [ctx.sessionId]: [{ text: 'host a started the clone' }] },
      knobs: KNOBS,
    })
    await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
    await waitForFile({ path: inPodHome(ctx, 'held'), timeoutMs: POD_EFFECT_WAIT_MS })
    return hostA
  },

  async inFlight(ctx) {
    expect(stagingDirsOf(ctx)).toHaveLength(1)
    expect(existsSync(join(ctx.workspace, FILE))).toBe(false)
    expect(await preparedOf(ctx)).toHaveLength(0)
  },

  async release(ctx) {
    await releaseFifo({ path: inPodHome(ctx, 'gate') })
  },

  async settled(ctx) {
    await waitUntil({
      what: 'the prepare to report the workspace prepared',
      check: async () => (await preparedOf(ctx)).length === 1,
      timeoutMs: POD_EFFECT_WAIT_MS,
    })
    expect(await cloneStatesOf(ctx)).not.toContain(EWorkspaceStepState.Failed)
    expect(readFileSync(join(ctx.workspace, FILE), 'utf8')).toBe(CONTENTS)
    expect(stagingDirsOf(ctx)).toEqual([])
  },

  async runs(ctx) {
    return (await cloneStatesOf(ctx)).filter((state) => state === EWorkspaceStepState.Done).length
  },
})
