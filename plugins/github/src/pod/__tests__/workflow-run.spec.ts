import { hostViewsOf } from '@dltech/atlas-plugin-sdk'
import { podLogOf } from '@dltech/atlas-plugin-sdk/testing'
import { podControlStub } from '@dltech/atlas-plugin-sdk/testing'
import { describe, expect, it } from 'bun:test'

import {
  toThreadId,
  type EventDraft,
  type PluginEventBody,
  type RecordBody,
  type RecordEvent,
} from '@dltech/atlas-core'
import { ECallStatus, type CallOp, type CallResult } from '@dltech/atlas-protocol'
import {
  EMPTY_CREW,
  EMPTY_ANALYTICS,
  EMPTY_CLASSIFIER,
  EMPTY_SESSIONS,
  EMPTY_WORKTREES,
  type PluginPodContext,
  EMPTY_POD_RESOURCES,
  EMPTY_MESSAGES,
} from '@dltech/atlas-plugin-sdk'

import {
  GITHUB_EVENT_RUN_ERROR,
  noCommitError,
  NO_RUN_ERROR,
  NO_RUN_FOR_PUSH_ERROR,
  NO_RUN_REPOSITORY_ERROR,
  UNRECOGNIZED_RUN_ERROR,
} from '../../core'
import { githubPod } from '..'
import { resolveRunTarget } from '../resolve-target'
import { fakeSubscriptions } from './support'

type Drafts = readonly (EventDraft | RecordBody | PluginEventBody)[]

const exec =
  (text: string, exitCode = 0) =>
  (onOutput?: (b: Uint8Array) => void): CallResult => {
    onOutput?.(new TextEncoder().encode(text))
    return {
      status: ECallStatus.Ok,
      op: 'exec',
      value: { exitCode, signal: null, outcome: 'exited', outputBytes: text.length },
    } as CallResult
  }

const rig = (answers: Record<string, ReturnType<typeof exec>>) => {
  const log: RecordEvent[] = []
  const calls: string[] = []
  const subscriptions = fakeSubscriptions()
  const append = async (drafts: Drafts): Promise<void> => {
    for (const body of drafts) {
      log.push({
        ...body,
        seq: log.length + 1,
        threadId: toThreadId('t1'),
        at: '2026-11-08T10:00:00.000Z',
      } as RecordEvent)
    }
  }
  const ctx: PluginPodContext = {
    control: { ...podControlStub, subscriptions: subscriptions.port },
    resources: EMPTY_POD_RESOURCES,
    crew: EMPTY_CREW,
    messages: EMPTY_MESSAGES,
    classifier: EMPTY_CLASSIFIER,
    analytics: EMPTY_ANALYTICS,
    sessions: EMPTY_SESSIONS,
    worktrees: EMPTY_WORKTREES,
    notify: async () => undefined,
    sessionId: 's1',
    append,
    ...podLogOf({ views: hostViewsOf({ hostViews: [], resources: [] }), events: () => log }),
    call: async (op: CallOp, options) => {
      const argv = op.op === 'exec' ? op.argv.join(' ') : ''
      calls.push(argv)
      const answer = answers[argv]
      if (answer === undefined) return exec('', 1)(options?.onOutput)
      return answer(options?.onOutput)
    },
    live: () => undefined,
    onDaemonEvent: () => () => undefined,
    log: () => undefined,
  }
  return { ctx, log, calls, subscriptions }
}

const invoke = async (args: { ctx: PluginPodContext; name: string; input: unknown }) => {
  const tool = githubPod.tools?.(args.ctx).find((candidate) => candidate.name === args.name)
  if (tool === undefined) throw new Error(`no tool ${args.name}`)
  return tool.invoke({
    input: args.input,
    signal: new AbortController().signal,
    idempotencyKey: 'k',
    projectDirectory: '/work',
    threadId: toThreadId('t1'),
  })
}

const NAME = 'gh repo view --json nameWithOwner -q .nameWithOwner'
const HEAD = 'gh pr view --json headRefName -q .headRefName'
const DEFAULT_BRANCH = 'gh repo view --json defaultBranchRef -q .defaultBranchRef.name'
const LATEST = 'gh run list --limit 1 --json databaseId,name'
const SHA = '9f2c1d4e5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d'
const HEAD_SHA = 'git rev-parse HEAD'
const TIP_JQ = '--jq {sha: .sha, at: .commit.committer.date}'
const TIP_AT = '2026-11-30T10:00:00Z'
const TIP_MS = Date.parse(TIP_AT)
const tipArgv = (branch: string) =>
  `gh api repos/o/r/commits/${encodeURIComponent(branch)} ${TIP_JQ}`
const tipAnswer = () => exec(JSON.stringify({ sha: SHA, at: TIP_AT }))
const HEAD_RUN = `gh run list --commit ${SHA} --limit 1 --json databaseId,name`

describe('resolveRunTarget', () => {
  it('takes a run in another repository without reading its status', async () => {
    const { ctx, calls } = rig({})
    expect(await resolveRunTarget({ ctx, input: 'Dltech/Atlas#9' })).toEqual({
      target: { kind: 'run', repo: 'github.com/dltech/atlas', runId: 9 },
      label: 'dltech/atlas#9',
    })
    expect(
      await resolveRunTarget({ ctx, input: 'https://github.com/o/r/actions/runs/12/job/3' }),
    ).toMatchObject({ target: { kind: 'run', repo: 'github.com/o/r', runId: 12 } })
    expect(calls).toEqual([])
  })

  it('takes a bare run id from the checkout repository', async () => {
    const { ctx } = rig({ [NAME]: exec('o/r') })
    expect(await resolveRunTarget({ ctx, input: '#42' })).toEqual({
      target: { kind: 'run', repo: 'github.com/o/r', runId: 42 },
      label: 'o/r#42',
    })
  })

  it('resolves a blank target to the newest run of this push', async () => {
    const { ctx, calls } = rig({
      [NAME]: exec('Dltech/Atlas'),
      [HEAD_SHA]: exec(SHA),
      [HEAD_RUN]: exec('[{"databaseId":77,"name":"deploy"}]'),
    })
    expect(await resolveRunTarget({ ctx, input: '' })).toMatchObject({
      target: { kind: 'run', repo: 'github.com/dltech/atlas', runId: 77 },
    })
    expect(calls).toContain(HEAD_RUN)
    expect(calls).not.toContain(LATEST)
  })

  it('refuses a blank target when this push has no run yet', async () => {
    const { ctx } = rig({ [NAME]: exec('o/r'), [HEAD_SHA]: exec(SHA), [HEAD_RUN]: exec('[]') })

    expect(await resolveRunTarget({ ctx, input: '' })).toEqual({ error: NO_RUN_FOR_PUSH_ERROR })
  })

  it('falls back to the newest run of the checkout when HEAD cannot be read', async () => {
    const { ctx } = rig({
      [NAME]: exec('Dltech/Atlas'),
      [HEAD_SHA]: exec('fatal: not a git repository', 128),
      [LATEST]: exec('[{"databaseId":77,"name":"deploy"}]'),
    })
    expect(await resolveRunTarget({ ctx, input: '' })).toMatchObject({
      target: { kind: 'run', repo: 'github.com/dltech/atlas', runId: 77 },
    })
  })

  it('refuses a blank target with NO_RUN_ERROR when the checkout has no run', async () => {
    const { ctx } = rig({
      [NAME]: exec('o/r'),
      [HEAD_SHA]: exec('fatal: not a git repository', 128),
      [LATEST]: exec('[]'),
    })
    expect(await resolveRunTarget({ ctx, input: '' })).toEqual({ error: NO_RUN_ERROR })
  })

  it('refuses a blank target when the repository cannot be read', async () => {
    const { ctx } = rig({})
    expect(await resolveRunTarget({ ctx, input: '' })).toEqual({ error: NO_RUN_REPOSITORY_ERROR })
  })

  it('resolves a selector with an explicit branch to the tip of that branch', async () => {
    const { ctx, calls } = rig({ [NAME]: exec('o/r'), [tipArgv('main')]: tipAnswer() })
    expect(await resolveRunTarget({ ctx, input: 'Deploy@main' })).toEqual({
      target: {
        kind: 'selector',
        repo: 'github.com/o/r',
        workflow: 'deploy.yml',
        branch: 'main',
        sha: SHA,
        committedAt: '2026-11-30T10:00:00.000Z',
      },
      label: 'o/r deploy.yml@main 9f2c1d4',
    })
    expect(calls).toEqual([NAME, tipArgv('main')])
  })

  it('url-encodes a branch with a slash when it reads the tip', async () => {
    const { ctx, calls } = rig({ [NAME]: exec('o/r'), [tipArgv('release/2.0')]: tipAnswer() })
    await resolveRunTarget({ ctx, input: 'deploy.yml@release/2.0' })
    expect(calls[1]).toContain('commits/release%2F2.0 ')
  })

  it('refuses a selector whose branch has no readable commit', async () => {
    const { ctx } = rig({ [NAME]: exec('o/r') })
    expect(await resolveRunTarget({ ctx, input: 'deploy.yml@gone' })).toEqual({
      error: noCommitError({ repo: 'o/r', branch: 'gone' }),
    })
    const garbled = rig({ [NAME]: exec('o/r'), [tipArgv('gone')]: exec('{"sha":"abc"}') })
    expect(await resolveRunTarget({ ctx: garbled.ctx, input: 'deploy.yml@gone' })).toEqual({
      error: noCommitError({ repo: 'o/r', branch: 'gone' }),
    })
  })

  it('takes a selector branch from the checkout pull request, then the default branch', async () => {
    const fromHead = rig({
      [NAME]: exec('o/r'),
      [HEAD]: exec('release/2.0'),
      [tipArgv('release/2.0')]: tipAnswer(),
    })
    expect(await resolveRunTarget({ ctx: fromHead.ctx, input: 'deploy.yml' })).toMatchObject({
      target: { kind: 'selector', workflow: 'deploy.yml', branch: 'release/2.0' },
    })

    const fromDefault = rig({
      [NAME]: exec('o/r'),
      [DEFAULT_BRANCH]: exec('main'),
      [tipArgv('main')]: tipAnswer(),
    })
    expect(await resolveRunTarget({ ctx: fromDefault.ctx, input: 'deploy.yml' })).toMatchObject({
      target: { kind: 'selector', workflow: 'deploy.yml', branch: 'main' },
    })
  })

  it('refuses a selector the checkout cannot place in a repository', async () => {
    const { ctx } = rig({})
    expect(await resolveRunTarget({ ctx, input: 'deploy.yml@main' })).toEqual({
      error: GITHUB_EVENT_RUN_ERROR,
    })
  })

  it('refuses a reference that names no run', async () => {
    const { ctx } = rig({})
    expect(await resolveRunTarget({ ctx, input: 'not a run' })).toEqual({
      error: UNRECOGNIZED_RUN_ERROR,
    })
  })
})

describe('github pod workflow-run subscriptions', () => {
  it('subscribes to a run and leases it by its run id', async () => {
    const { ctx, subscriptions } = rig({})
    const outcome = await invoke({
      ctx,
      name: 'subscription',
      input: { action: 'subscribe', provider: 'github.workflow-run', target: 'o/r#5' },
    })
    expect(outcome.ok).toBe(true)
    expect([...subscriptions.rows.values()]).toMatchObject([
      {
        provider: 'github.workflow-run',
        label: 'o/r#5',
        target: { kind: 'run', repo: 'github.com/o/r', runId: 5 },
      },
    ])
    expect(subscriptions.leases).toEqual([
      { repo: 'github.com/o/r', subject: { kind: 'workflow-run', selector: '#run:5' } },
    ])
  })

  it('subscribes to a selector pinned to the branch tip and leases it with the sha and commit time', async () => {
    const { ctx, subscriptions } = rig({ [NAME]: exec('o/r'), [tipArgv('main')]: tipAnswer() })
    await invoke({
      ctx,
      name: 'subscription',
      input: { action: 'subscribe', provider: 'github.workflow-run', target: 'deploy.yml@main' },
    })
    expect([...subscriptions.rows.values()][0]).toMatchObject({
      target: {
        kind: 'selector',
        repo: 'github.com/o/r',
        workflow: 'deploy.yml',
        branch: 'main',
        sha: SHA,
        committedAt: '2026-11-30T10:00:00.000Z',
      },
      label: 'o/r deploy.yml@main 9f2c1d4',
    })
    expect(subscriptions.leases).toEqual([
      {
        repo: 'github.com/o/r',
        subject: {
          kind: 'workflow-run',
          selector: `#workflow:deploy.yml@main@${SHA}@${TIP_MS}`,
        },
      },
    ])
  })

  it('refuses a selector subscription when the branch tip cannot be read', async () => {
    const { ctx, subscriptions } = rig({ [NAME]: exec('o/r') })
    const outcome = await invoke({
      ctx,
      name: 'subscription',
      input: { action: 'subscribe', provider: 'github.workflow-run', target: 'deploy.yml@main' },
    })
    expect(outcome.ok).toBe(false)
    expect(outcome.ok ? '' : outcome.reason).toContain(
      noCommitError({ repo: 'o/r', branch: 'main' }),
    )
    expect(subscriptions.rows.size).toBe(0)
  })

  it('returns the existing subscription for the same run', async () => {
    const { ctx, subscriptions } = rig({})
    await invoke({
      ctx,
      name: 'subscription',
      input: { action: 'subscribe', provider: 'github.workflow-run', target: 'o/r#5' },
    })
    const again = await invoke({
      ctx,
      name: 'subscription',
      input: {
        action: 'subscribe',
        provider: 'github.workflow-run',
        target: 'https://github.com/o/r/actions/runs/5',
      },
    })
    expect(again.ok && again.modelText).toContain('Already subscribed')
    expect(subscriptions.rows.size).toBe(1)
  })

  it('keeps a pull request and a run that share a number apart', async () => {
    const { ctx, subscriptions } = rig({})
    await invoke({
      ctx,
      name: 'subscription',
      input: { action: 'subscribe', provider: 'github.pull-request', target: 'o/r#5' },
    })
    await invoke({
      ctx,
      name: 'subscription',
      input: { action: 'subscribe', provider: 'github.workflow-run', target: 'o/r#5' },
    })
    expect([...subscriptions.rows.values()].map((row) => row.provider)).toEqual([
      'github.pull-request',
      'github.workflow-run',
    ])
  })

  it('refuses an unknown provider naming both', async () => {
    const { ctx } = rig({})
    const outcome = await invoke({
      ctx,
      name: 'subscription',
      input: { action: 'subscribe', provider: 'slack' },
    })
    expect(outcome.ok).toBe(false)
    expect(outcome.ok ? '' : outcome.reason).toContain('github.pull-request')
    expect(outcome.ok ? '' : outcome.reason).toContain('github.workflow-run')
  })

  it('lists both providers with a target hint each', async () => {
    const { ctx } = rig({})
    await invoke({
      ctx,
      name: 'subscription',
      input: { action: 'subscribe', provider: 'github.workflow-run', target: 'o/r#5' },
    })
    const listed = await invoke({ ctx, name: 'subscription', input: { action: 'list' } })
    const text = listed.ok ? listed.modelText : ''
    expect(text).toContain('github.pull-request')
    expect(text).toContain('github.workflow-run')
    expect(text).toContain('<workflow>@<branch>')
    expect(text).toContain('o/r#5')
  })
})
