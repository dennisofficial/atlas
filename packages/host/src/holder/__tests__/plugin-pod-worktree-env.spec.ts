import { describe, expect, it } from 'bun:test'

import { toRunId, toThreadId } from '@dltech/atlas-core'
import { EMPTY_CREW } from '@dltech/atlas-plugin-sdk'

import type { HeldSessionDeps } from '../held-session-deps'
import { pluginPodContextOf } from '../plugin-pod'
import type { SessionRuntime } from '../ports'
import type { SessionRecord } from '../record/record-adapter'

const SESSION_ENV = { GH_TOKEN: 'ghs_session', GIT_CONFIG_COUNT: '1' }
const ADD_ARGV = 'git worktree add /work/.atlas/worktrees/topic -b topic origin/main'
const LISTING = ['worktree /work', `HEAD ${'1'.repeat(40)}`, 'branch refs/heads/main', ''].join(
  '\n',
)

type ExecSeen = { argv: string; env: Record<string, string> | undefined }
type Answer = { stdout?: string; code?: number }

const rigOf = (
  answers: Record<string, Answer>,
  extra: { mountCheckout?: (args: { directory: string }) => Promise<void> } = {},
) => {
  const seen: ExecSeen[] = []
  const runtime = {
    launchDirectory: '/work',
    env: async () => SESSION_ENV,
    ...(extra.mountCheckout === undefined ? {} : { mountCheckout: extra.mountCheckout }),
    remoteCalls: {
      invoke: async (call: {
        op: { op: string; argv?: readonly string[]; env?: Record<string, string> }
        onOutput?: (bytes: Uint8Array) => void
      }) => {
        if (call.op.op !== 'exec') return { status: 'ok', op: call.op.op, value: undefined }
        const argv = (call.op.argv ?? []).join(' ')
        seen.push({ argv, env: call.op.env })
        const answer = answers[argv] ?? { code: 1 }
        if (answer.stdout !== undefined) call.onOutput?.(new TextEncoder().encode(answer.stdout))
        return {
          status: 'ok',
          key: 'k',
          op: 'exec',
          value: { exitCode: answer.code ?? 0, signal: null, outcome: 'exited', outputBytes: 0 },
        }
      },
      onEvent: () => () => undefined,
      daemonCapabilities: () => undefined,
    },
  } as unknown as SessionRuntime
  const ctx = pluginPodContextOf({
    deps: {
      sessionId: 'session-1',
      ids: { nextRunId: () => toRunId('run-1') },
      bus: {},
    } as unknown as HeldSessionDeps,
    runtime,
    record: {} as unknown as SessionRecord,
    threadId: toThreadId('thread-1'),
    signal: new AbortController().signal,
    crew: EMPTY_CREW,
  })
  return { ctx, seen }
}

const answersOf = (add: Answer): Record<string, Answer> => ({
  'git worktree list --porcelain': { stdout: LISTING },
  'git fetch origin': { code: 0 },
  'git symbolic-ref --quiet --short refs/remotes/origin/HEAD': { stdout: 'origin/main\n' },
  [ADD_ARGV]: add,
  'git branch -D topic': { code: 0 },
})

describe('creating a worktree on the pod', () => {
  it('runs every git command with the session env, so a private origin can be fetched', async () => {
    const { ctx, seen } = rigOf(answersOf({ code: 0 }))

    const entry = await ctx.worktrees.create({ cwd: '/work', name: 'topic' })

    expect(entry).toEqual({
      path: '/work/.atlas/worktrees/topic',
      branch: 'topic',
      base: 'origin/main',
      staleBase: false,
    })
    expect(seen.map((exec) => exec.argv)).toContain('git fetch origin')
    expect(seen.map((exec) => exec.argv)).toContain(ADD_ARGV)
    expect(seen.every((exec) => exec.env?.GH_TOKEN === 'ghs_session')).toBe(true)
  })

  it('deletes the branch git made when the checkout of the new worktree fails', async () => {
    const { ctx, seen } = rigOf(answersOf({ code: 128 }))

    await expect(ctx.worktrees.create({ cwd: '/work', name: 'topic' })).rejects.toThrow()

    expect(seen.map((exec) => exec.argv)).toContain('git branch -D topic')
  })

  it('keeps a branch that was there before the failed checkout', async () => {
    const { ctx, seen } = rigOf({
      ...answersOf({ code: 128 }),
      'git rev-parse --verify --quiet refs/heads/topic': { stdout: `${'2'.repeat(40)}\n` },
    })

    await expect(ctx.worktrees.create({ cwd: '/work', name: 'topic' })).rejects.toThrow()

    expect(seen.map((exec) => exec.argv)).not.toContain('git branch -D topic')
  })
})

describe('the Cloud files a newly created worktree needs', () => {
  it('are in place before the creation returns', async () => {
    const mounted: string[] = []
    const { ctx } = rigOf(answersOf({ code: 0 }), {
      mountCheckout: async ({ directory }) => {
        await new Promise((resolve) => setTimeout(resolve, 5))
        mounted.push(directory)
      },
    })

    const entry = await ctx.worktrees.create({ cwd: '/work', name: 'topic' })

    expect(mounted).toEqual([entry.path])
  })
})
