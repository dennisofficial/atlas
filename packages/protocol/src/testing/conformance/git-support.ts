import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { afterAll } from 'bun:test'

import { type BranchSet, type CallOp } from '../../ops'
import type { DaemonSession } from '../client'
import { runToEnd } from './support'

export const gitEnv = {
  ...process.env,
  GIT_AUTHOR_NAME: 'Atlas Test',
  GIT_AUTHOR_EMAIL: 'atlas@test.invalid',
  GIT_COMMITTER_NAME: 'Atlas Test',
  GIT_COMMITTER_EMAIL: 'atlas@test.invalid',
}

export const tempDirs: string[] = []

afterAll(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true })
  tempDirs.length = 0
})

export const git = async (args: { repoPath: string; argv: readonly string[] }): Promise<string> => {
  const child = Bun.spawn({
    cmd: ['git', ...args.argv],
    cwd: args.repoPath,
    env: gitEnv,
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const [stdout, stderr, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ])
  if (code !== 0) throw new Error(`git ${args.argv.join(' ')} exited ${code}: ${stderr}`)
  return stdout
}

export const makeRepo = async (): Promise<string> => {
  const dir = mkdtempSync(join(tmpdir(), 'atlas-git-conformance-'))
  tempDirs.push(dir)
  await git({ repoPath: dir, argv: ['init', '-b', 'main'] })
  writeFileSync(join(dir, 'seed.txt'), 'seed\n')
  await git({ repoPath: dir, argv: ['add', 'seed.txt'] })
  await git({ repoPath: dir, argv: ['commit', '-m', 'seed'] })
  return dir
}

export const createBranches = async (args: {
  repoPath: string
  names: readonly string[]
}): Promise<void> => {
  for (const name of args.names) await git({ repoPath: args.repoPath, argv: ['branch', name] })
}

export const gitOp = (op: 'git.watch' | 'git.unwatch' | 'git.read', repoPath: string): CallOp => ({
  op,
  repoPath,
})

export const checkpointCreateOp = (args: {
  repoPath: string
  ref: string
  keep: number
}): CallOp => ({ op: 'git.checkpoint.create', ...args })

export const checkpointListOp = (args: { repoPath: string; prefix: string }): CallOp => ({
  op: 'git.checkpoint.list',
  ...args,
})

export const checkpointRestoreOp = (args: {
  repoPath: string
  ref: string
  backupRef: string
  keep: number
}): CallOp => ({ op: 'git.checkpoint.restore', ...args })

export const runCallOp = async (args: { session: DaemonSession; key: string; op: CallOp }) =>
  await runToEnd({
    session: args.session,
    key: args.key,
    op: args.op,
    timeoutMs: 15000,
  })

export const runGitOp = async (args: {
  session: DaemonSession
  key: string
  op: 'git.watch' | 'git.unwatch' | 'git.read'
  repoPath: string
}) => await runCallOp({ session: args.session, key: args.key, op: gitOp(args.op, args.repoPath) })

export const gitText = async (args: {
  repoPath: string
  argv: readonly string[]
}): Promise<string> => (await git(args)).replace(/\n$/, '')

export const writeRepoFile = (args: { repoPath: string; path: string; text: string }): void => {
  const full = join(args.repoPath, args.path)
  mkdirSync(dirname(full), { recursive: true })
  writeFileSync(full, args.text)
}

export const waitForBranchSet = async (args: {
  session: DaemonSession
  contains: string
  timeoutMs?: number
}): Promise<BranchSet> => {
  const deadline = Date.now() + (args.timeoutMs ?? 8000)
  for (;;) {
    const remaining = deadline - Date.now()
    if (remaining <= 0) {
      throw new Error(
        `no git.branches event containing ${args.contains}; saw ${JSON.stringify(args.session.frames().filter((f) => f.kind === 'event'))}`,
      )
    }
    const frame = await args.session.until(
      (candidate) =>
        candidate.kind === 'event' &&
        candidate.event.type === 'git.branches' &&
        candidate.event.set.branches.some((branch) => branch.name === args.contains),
      { label: `git.branches containing ${args.contains}`, timeoutMs: remaining },
    )
    if (frame.kind !== 'event' || frame.event.type !== 'git.branches')
      throw new Error('unreachable')
    return frame.event.set
  }
}

export const branchSetsUntil = async (args: {
  session: DaemonSession
  names: readonly string[]
}): Promise<readonly BranchSet[]> => {
  const sets: BranchSet[] = []
  for (;;) {
    const frame = await args.session.until(
      (candidate) => candidate.kind === 'event' && candidate.event.type === 'git.branches',
      { label: `git.branches containing ${args.names.join(', ')}` },
    )
    if (frame.kind !== 'event' || frame.event.type !== 'git.branches')
      throw new Error('unreachable')
    const { set } = frame.event
    sets.push(set)
    const seen = new Set(set.branches.map((branch) => branch.name))
    if (args.names.every((name) => seen.has(name))) return sets
  }
}

export const collectEvents = (args: {
  session: DaemonSession
  ms: number
}): Promise<readonly BranchSet[]> =>
  new Promise((resolve) => {
    const sets: BranchSet[] = []
    const timer = setTimeout(() => {
      args.session.close()
      resolve(sets)
    }, args.ms)
    void (async () => {
      for (;;) {
        try {
          const frame = await args.session.until(
            (candidate) => candidate.kind === 'event' && candidate.event.type === 'git.branches',
            { label: 'git.branches', timeoutMs: args.ms },
          )
          if (frame.kind !== 'event' || frame.event.type !== 'git.branches') continue
          sets.push(frame.event.set)
        } catch {
          clearTimeout(timer)
          resolve(sets)
          return
        }
      }
    })()
  })
