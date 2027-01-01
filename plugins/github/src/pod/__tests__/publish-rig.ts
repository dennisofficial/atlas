import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { ToolOutcome } from '@dltech/atlas-core'
import type { PluginPodContext, PodBot } from '@dltech/atlas-plugin-sdk'
import { ECallStatus, EExecOutcome } from '@dltech/atlas-protocol'

import { PublishBranchTool } from '../publish-tool'
import { fakeGithubApi, type FakeGithubFaults } from './publish-github'

export const REPO = 'acme/widgets'
export const REMOTE_URL = `https://github.com/${REPO}.git`

const GIT_ENV = {
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'Agent',
  GIT_AUTHOR_EMAIL: 'agent@example.com',
  GIT_COMMITTER_NAME: 'Agent',
  GIT_COMMITTER_EMAIL: 'agent@example.com',
}

export type Ran = { exitCode: number; text: string }

export const spawned = async (args: {
  argv: readonly string[]
  cwd: string
  env?: Record<string, string> | undefined
  input?: string | undefined
}): Promise<Ran> => {
  const child = Bun.spawn([...args.argv], {
    cwd: args.cwd,
    env: { ...process.env, ...GIT_ENV, ...args.env },
    stdin: args.input === undefined ? 'ignore' : new TextEncoder().encode(args.input),
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ])
  return { exitCode, text: `${stdout}${stderr}` }
}

export const gitIn =
  (cwd: string) =>
  async (...argv: string[]): Promise<string> => {
    const ran = await spawned({ argv: ['git', ...argv], cwd })
    if (ran.exitCode !== 0) throw new Error(`git ${argv.join(' ')}: ${ran.text}`)
    return ran.text.trim()
  }

export const publishRig = async () => {
  const root = await mkdtemp(join(tmpdir(), 'atlas-publish-'))
  const bare = join(root, 'github.git')
  const work = join(root, 'work')
  await gitIn(root)('init', '--quiet', '--bare', '--initial-branch=main', bare)
  await gitIn(root)('init', '--quiet', '--initial-branch=main', work)
  const git = gitIn(work)
  const remote = gitIn(bare)
  await git('remote', 'add', 'origin', REMOTE_URL)
  await git('config', `url.file://${bare}.insteadOf`, REMOTE_URL)
  await Bun.write(join(work, 'README.md'), 'widgets\n')
  await Bun.write(join(work, 'old.txt'), 'to be deleted\n')
  await Bun.write(join(work, 'name.txt'), 'to be renamed\n')
  await git('add', '--all')
  await git('commit', '--quiet', '-m', 'initial')
  await git('push', '--quiet', 'origin', 'main')
  await git('fetch', '--quiet', 'origin')

  const faults: FakeGithubFaults = {}
  const api = fakeGithubApi({ bare, faults })
  const permissions: Record<string, string> = { contents: 'write', pull_requests: 'write' }
  const asked: string[] = []
  let refusal: string | undefined
  const bot: PodBot = {
    access: async ({ repo }) => {
      asked.push(repo)
      if (refusal !== undefined) return { ok: false, reason: refusal }
      return { ok: true, token: 'ghs_bot', permissions }
    },
  }
  const ran: { argv: readonly string[]; env: Record<string, string> | undefined }[] = []

  const call: PluginPodContext['call'] = async (op, options) => {
    if (op.op !== 'exec') throw new Error(`unexpected op ${op.op}`)
    ran.push({ argv: op.argv, env: op.env })
    const result =
      op.argv[0] === 'gh'
        ? await api.handle(op.argv.slice(2))
        : await spawned({ argv: op.argv, cwd: op.cwd ?? work, env: op.env })
    options?.onOutput?.(new TextEncoder().encode(result.text))
    return {
      status: ECallStatus.Ok,
      op: 'exec',
      value: {
        exitCode: result.exitCode,
        signal: null,
        outcome: EExecOutcome.Exited,
        outputBytes: result.text.length,
      },
    }
  }

  let calls = 0
  const publish = (directory?: string): Promise<ToolOutcome> =>
    new PublishBranchTool({ call, bot }).invoke({
      input: directory === undefined ? {} : { directory },
      signal: new AbortController().signal,
      idempotencyKey: `run-1:call-${(calls += 1)}`,
      projectDirectory: work,
      threadId: 't1' as never,
    })

  return {
    root,
    bare,
    work,
    git,
    remote,
    call,
    bot,
    api,
    faults,
    permissions,
    asked,
    ran,
    publish,
    published: async (): Promise<string> => {
      const outcome = await publish()
      if (!outcome.ok) throw new Error(outcome.reason)
      return outcome.modelText
    },
    startBranch: async (name = 'feature/parts') => {
      await git('switch', '--quiet', '-c', name)
      return name
    },
    refuse: (reason: string) => {
      refusal = reason
    },
    write: (path: string, content: string | Uint8Array) => Bun.write(join(work, path), content),
    commit: async (message: string) => {
      await git('add', '--all')
      await git('commit', '--quiet', '-m', message)
      return await git('rev-parse', 'HEAD')
    },
    temporaryRefs: () => remote('for-each-ref', 'refs/atlas-bot'),
    remove: () => rm(root, { recursive: true, force: true }),
  }
}

export type PublishRig = Awaited<ReturnType<typeof publishRig>>

export const textOf = (outcome: ToolOutcome): string =>
  outcome.ok ? outcome.modelText : outcome.reason

export const treeOf = (git: PublishRig['git'], ref: string) =>
  git('ls-tree', '-r', '--full-tree', ref)

export const subjects = (git: PublishRig['git'], range: string) =>
  git('log', '--topo-order', '--reverse', '--format=%s', range)
