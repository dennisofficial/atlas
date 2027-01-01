import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { expect } from 'bun:test'

import { callIdOf } from './fault-support'
import {
  describeHandoff,
  POD_EFFECT_WAIT_MS,
  waitUntil,
  type HandoffContext,
} from '../../testing/handoff-suite'
import type { HostProcess } from '../../testing/fault-rig'

const CALL_ID = 'c1'
const KNOBS = { plugins: true, atlasBot: true }
const REMOTE_URL = 'https://github.com/acme/widgets.git'
const FAKE_GH = join(import.meta.dir, '../../testing/rig-fake-gh.ts')

type Checkout = { head: string; status: string }

const checkouts = new Map<string, Checkout>()

const git = (cwd: string, ...argv: string[]): string => {
  const ran = spawnSync('git', argv, {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' },
  })
  if (ran.status !== 0) throw new Error(`git ${argv.join(' ')}: ${ran.stderr}`)
  return ran.stdout.trim()
}

const bareOf = (ctx: HandoffContext): string => join(ctx.workspace, 'github.git')
const workOf = (ctx: HandoffContext): string => join(ctx.workspace, 'repo')

const commitFile = (work: string, name: string): void => {
  writeFileSync(join(work, `${name}.txt`), `${name}\n`)
  git(work, 'add', '--all')
  git(work, 'commit', '--quiet', '-m', `add ${name}`)
}

const prepareCheckout = (ctx: HandoffContext): void => {
  const bare = bareOf(ctx)
  const work = workOf(ctx)
  git(ctx.workspace, 'init', '--quiet', '--bare', '--initial-branch=main', bare)
  git(ctx.workspace, 'init', '--quiet', '--initial-branch=main', work)
  git(work, 'config', 'user.name', 'Agent')
  git(work, 'config', 'user.email', 'agent@example.com')
  git(work, 'remote', 'add', 'origin', REMOTE_URL)
  git(work, 'config', `url.file://${bare}.insteadOf`, REMOTE_URL)
  commitFile(work, 'readme')
  git(work, 'push', '--quiet', 'origin', 'main')
  git(work, 'switch', '--quiet', '-c', 'feature')
  commitFile(work, 'a')
  commitFile(work, 'b')
  writeFileSync(join(work, 'staged.txt'), 'staged\n')
  git(work, 'add', 'staged.txt')
  writeFileSync(join(work, 'untracked.txt'), 'untracked\n')
  checkouts.set(ctx.sessionId, {
    head: git(work, 'rev-parse', 'HEAD'),
    status: git(work, 'status', '--porcelain'),
  })
}

const installFakeGh = (ctx: HandoffContext): void => {
  const bin = join(ctx.daemon.home, 'bin')
  mkdirSync(bin, { recursive: true })
  const flags = [
    `--home ${ctx.daemon.home}`,
    `--bare ${bareOf(ctx)}`,
    `--gate ${ctx.gate('gate')}`,
    `--runs ${ctx.path('runs')}`,
    `--log ${ctx.path('commits')}`,
  ].join(' ')
  writeFileSync(
    join(bin, 'gh'),
    `#!/bin/sh\nexec ${process.execPath} ${FAKE_GH} ${flags} -- "$@"\n`,
    { mode: 0o755 },
  )
}

const resultsOf = async (ctx: HandoffContext) =>
  (await ctx.events()).filter((row) => row.type === 'tool-result' && callIdOf(row) === CALL_ID)

const dispatchesOf = async (ctx: HandoffContext) =>
  (await ctx.events()).filter((row) => row.type === 'tool-dispatched' && callIdOf(row) === CALL_ID)

type ResultBody = { output?: unknown; error?: { message: string } }

const resultOf = async (ctx: HandoffContext): Promise<ResultBody> => {
  await waitUntil({
    what: 'publish_branch to report its end',
    check: async () => (await resultsOf(ctx)).length === 1,
  })
  const [result] = await resultsOf(ctx)
  return (result?.event ?? {}) as ResultBody
}

const publishedBranches = (ctx: HandoffContext): string =>
  git(bareOf(ctx), 'for-each-ref', '--format=%(refname)', 'refs/heads/feature')

const commitsCreated = (ctx: HandoffContext): number => {
  const log = join(ctx.workspace, 'commits')
  return existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').length : 0
}

const expectLocalWorkIntact = (ctx: HandoffContext): void => {
  const work = workOf(ctx)
  expect(git(work, 'status', '--porcelain')).toBe(checkouts.get(ctx.sessionId)?.status ?? '')
  expect(readFileSync(join(work, 'staged.txt'), 'utf8')).toBe('staged\n')
  expect(readFileSync(join(work, 'untracked.txt'), 'utf8')).toBe('untracked\n')
}

describeHandoff({
  name: 'publish_branch between two commits of the Atlas bot',
  prompt: 'publish the branch',
  knobs: KNOBS,

  async start(ctx): Promise<HostProcess> {
    prepareCheckout(ctx)
    installFakeGh(ctx)
    const hostA = await ctx.rig.spawnHost({
      label: 'host-a',
      daemonUrl: ctx.daemon.url,
      workspace: ctx.workspace,
      knobs: KNOBS,
      scripts: {
        [ctx.sessionId]: [
          { calls: [{ callId: CALL_ID, name: 'publish_branch', input: { directory: 'repo' } }] },
          { text: 'host a finished' },
        ],
      },
    })
    await ctx.rig.claim({ sessionId: ctx.sessionId, label: 'host-a', timeoutMs: 30_000 })
    await waitUntil({
      what: 'publish_branch to be dispatched',
      check: async () => (await dispatchesOf(ctx)).length === 1,
    })
    await ctx.waitFor('runs', POD_EFFECT_WAIT_MS)
    return hostA
  },

  async inFlight(ctx) {
    expect(await dispatchesOf(ctx)).toHaveLength(1)
    expect(await resultsOf(ctx)).toHaveLength(0)
    expect(commitsCreated(ctx)).toBe(1)
    expect(publishedBranches(ctx)).toBe('')
  },

  async release(ctx) {
    await ctx.release('gate')
  },

  async settled(ctx) {
    const result = await resultOf(ctx)
    expect(result.error).toBeUndefined()
    const bare = bareOf(ctx)
    const work = workOf(ctx)
    expect(git(bare, 'log', '--format=%s', 'main..feature')).toBe('add b\nadd a')
    expect(git(bare, 'rev-list', '--count', 'feature')).toBe('3')
    expect(commitsCreated(ctx)).toBe(2)
    expect(git(work, 'rev-parse', 'HEAD')).toBe(git(bare, 'rev-parse', 'feature'))
    expect(git(bare, 'for-each-ref', 'refs/atlas-bot')).toBe('')
    expectLocalWorkIntact(ctx)
    expect(await dispatchesOf(ctx)).toHaveLength(1)
  },

  async runs(ctx) {
    return ctx.runCount('runs')
  },

  async interrupted(ctx) {
    const result = await resultOf(ctx)
    expect(result.error?.message).toContain('interrupted by a daemon restart')
    expect(publishedBranches(ctx)).toBe('')
    expect(git(workOf(ctx), 'rev-parse', 'HEAD')).toBe(checkouts.get(ctx.sessionId)?.head ?? '')
    expectLocalWorkIntact(ctx)
    expect(await dispatchesOf(ctx)).toHaveLength(1)
    expect(commitsCreated(ctx)).toBe(1)
  },
})
