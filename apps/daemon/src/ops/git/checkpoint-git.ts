import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, rm, stat, utimes } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'

import { prunedRefsOf, refPrefixOf } from '@dltech/atlas-core'
import { CallFailureError, ECallFailure } from '@dltech/atlas-protocol'

import type { DaemonOpsDeps } from '../deps'
import { runGit } from './git'

const CHECKPOINT_IDENTITY = {
  GIT_AUTHOR_NAME: 'Atlas',
  GIT_AUTHOR_EMAIL: 'atlas@byatlas.io',
  GIT_COMMITTER_NAME: 'Atlas',
  GIT_COMMITTER_EMAIL: 'atlas@byatlas.io',
}

const WORKTREE_LINE = 'worktree: '

export type Git = { deps: DaemonOpsDeps; repoPath: string }

type TempIndex = { path: string; dispose(): Promise<void> }

const spawned = (error: unknown): boolean =>
  error instanceof CallFailureError && error.failure.code === ECallFailure.SpawnFailed

const linesOf = (output: string): string[] => output.split('\n').filter((line) => line !== '')

export const messageFor = (args: { headline: string; repoPath: string }): string =>
  `${args.headline}\n\n${WORKTREE_LINE}${args.repoPath}`

export const worktreeOfMessage = (message: string): string | undefined => {
  const line = message.split('\n').find((candidate) => candidate.startsWith(WORKTREE_LINE))
  return line === undefined ? undefined : line.slice(WORKTREE_LINE.length).trim()
}

export const tempIndexOf = async (args: { deps: DaemonOpsDeps }): Promise<TempIndex> => {
  const dir = join(args.deps.home, 'checkpoint-indexes', randomUUID())
  await mkdir(dir, { recursive: true })
  return {
    path: join(dir, 'index'),
    dispose: async () => {
      await rm(dir, { recursive: true, force: true })
    },
  }
}

export const toplevelOf = async (args: {
  deps: DaemonOpsDeps
  repoPath: string
}): Promise<string | undefined> => {
  try {
    const output = await runGit({
      deps: args.deps,
      repoPath: args.repoPath,
      argv: ['rev-parse', '--show-toplevel'],
    })
    const toplevel = output.trim()
    return toplevel === '' ? undefined : toplevel
  } catch (error) {
    if (spawned(error)) throw error
    return undefined
  }
}

export const commitOf = async (args: Git & { ref: string }): Promise<string> => {
  let output: string
  try {
    output = await runGit({
      deps: args.deps,
      repoPath: args.repoPath,
      argv: ['rev-parse', '--verify', '--quiet', `${args.ref}^{commit}`],
    })
  } catch (error) {
    if (spawned(error)) throw error
    throw new CallFailureError({
      code: ECallFailure.NotFound,
      message: `no checkpoint ref: ${args.ref}`,
    })
  }
  const commit = output.trim()
  if (commit === '') {
    throw new CallFailureError({
      code: ECallFailure.NotFound,
      message: `no checkpoint ref: ${args.ref}`,
    })
  }
  return commit
}

export const treeOf = async (args: Git & { commit: string }): Promise<string> =>
  (
    await runGit({
      deps: args.deps,
      repoPath: args.repoPath,
      argv: ['rev-parse', `${args.commit}^{tree}`],
    })
  ).trim()

const realIndexOf = async (args: Git): Promise<string> => {
  const output = await runGit({
    deps: args.deps,
    repoPath: args.repoPath,
    argv: ['rev-parse', '--git-path', 'index'],
  })
  const path = output.trim()
  return isAbsolute(path) ? path : resolve(args.repoPath, path)
}

const headOf = async (args: Git): Promise<string | undefined> => {
  try {
    const output = await runGit({
      deps: args.deps,
      repoPath: args.repoPath,
      argv: ['rev-parse', '--verify', 'HEAD'],
    })
    const head = output.trim()
    return head === '' ? undefined : head
  } catch (error) {
    if (spawned(error)) throw error
    return undefined
  }
}

const copyIndex = async (args: { from: string; to: string }): Promise<void> => {
  if (!existsSync(args.from)) return
  const recorded = await stat(args.from)
  await copyFile(args.from, args.to)
  // git re-reads an entry only when its mtime is not older than the index file's, so a
  // fresh copy would hide an edit made in the same tick; the copy keeps the source time.
  // https://git-scm.com/docs/git-update-index#_racy_git
  await utimes(args.to, recorded.atime, recorded.mtime)
}

export const snapshotCommit = async (args: Git & { headline: string }): Promise<string> => {
  const realIndex = await realIndexOf(args)
  const temp = await tempIndexOf({ deps: args.deps })
  try {
    await copyIndex({ from: realIndex, to: temp.path })
    const env = { ...CHECKPOINT_IDENTITY, GIT_INDEX_FILE: temp.path }
    await runGit({ ...args, argv: ['add', '-A'], env })
    const tree = (await runGit({ ...args, argv: ['write-tree'], env })).trim()
    const head = await headOf(args)
    const parents = head === undefined ? [] : ['-p', head]
    const commit = await runGit({
      ...args,
      argv: [
        'commit-tree',
        tree,
        ...parents,
        '-m',
        messageFor({ headline: args.headline, repoPath: args.repoPath }),
      ],
      env,
    })
    return commit.trim()
  } finally {
    await temp.dispose()
  }
}

export const refsUnder = async (args: Git & { prefix: string }): Promise<string[]> => {
  const output = await runGit({
    deps: args.deps,
    repoPath: args.repoPath,
    argv: ['for-each-ref', '--format=%(refname)', args.prefix],
  })
  return linesOf(output)
}

export const pruneRefs = async (args: Git & { ref: string; keep: number }): Promise<string[]> => {
  const prefix = refPrefixOf(args.ref)
  const refs = await refsUnder({ ...args, prefix })
  const pruned = prunedRefsOf({ refs, prefix, keep: args.keep })
  for (const ref of pruned) {
    await runGit({ deps: args.deps, repoPath: args.repoPath, argv: ['update-ref', '-d', ref] })
  }
  return pruned
}
