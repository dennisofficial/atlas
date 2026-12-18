import { hostViewsOf } from '@dltech/atlas-plugin-sdk'
import { podControlStub, podLogOf } from '@dltech/atlas-plugin-sdk/testing'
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

import { githubPod } from '..'
import { fakeSubscriptions } from './support'

type Drafts = readonly (EventDraft | RecordBody | PluginEventBody)[]

export const exec =
  (text: string, exitCode = 0) =>
  (onOutput?: (b: Uint8Array) => void): CallResult => {
    onOutput?.(new TextEncoder().encode(text))
    return {
      status: ECallStatus.Ok,
      op: 'exec',
      value: { exitCode, signal: null, outcome: 'exited', outputBytes: text.length },
    } as CallResult
  }

export const rig = (answers: Record<string, ReturnType<typeof exec>>) => {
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

export const invoke = async (args: { ctx: PluginPodContext; name: string; input: unknown }) => {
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

export const NAME = 'gh repo view --json nameWithOwner -q .nameWithOwner'
export const HEAD = 'gh pr view --json headRefName -q .headRefName'
export const DEFAULT_BRANCH = 'gh repo view --json defaultBranchRef -q .defaultBranchRef.name'
export const LATEST = 'gh run list --limit 1 --json databaseId,name'
export const SHA = '9f2c1d4e5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d'
export const HEAD_SHA = 'git rev-parse HEAD'
export const TIP_JQ = '--jq {sha: .sha, at: .commit.committer.date}'
export const TIP_AT = '2026-11-30T10:00:00Z'
export const TIP_MS = Date.parse(TIP_AT)
export const tipArgvFor = ({ repo, branch }: { repo: string; branch: string }) =>
  `gh api repos/${repo}/commits/${encodeURIComponent(branch)} ${TIP_JQ}`
export const tipArgv = (branch: string) => tipArgvFor({ repo: 'o/r', branch })
export const tipAnswer = () => exec(JSON.stringify({ sha: SHA, at: TIP_AT }))
export const HEAD_RUN = `gh run list --commit ${SHA} --limit 1 --json databaseId,name`
export const WORKFLOW_JQ = '.workflows[] | {name: .name, path: .path}'
export const workflowsArgv = (repo: string) =>
  `gh api --paginate repos/${repo}/actions/workflows -q ${WORKFLOW_JQ}`
export const workflowsAnswer = (workflows: readonly { name: string; path: string }[]) =>
  exec(workflows.map((workflow) => JSON.stringify(workflow)).join('\n'))
