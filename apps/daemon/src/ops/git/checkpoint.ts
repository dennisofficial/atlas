import { lstat, readdir, rmdir, unlink } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import {
  CallFailureError,
  ECallFailure,
  type GitCheckpointCreateOp,
  type GitCheckpointCreated,
  type GitCheckpointList,
  type GitCheckpointListOp,
  type GitCheckpointRestoreOp,
  type GitCheckpointRestored,
} from '@dltech/atlas-protocol'

import type { DaemonOpsDeps } from '../deps'
import {
  type Git,
  commitOf,
  pruneRefs,
  refsUnder,
  snapshotCommit,
  tempIndexOf,
  toplevelOf,
  treeOf,
  worktreeOfMessage,
} from './checkpoint-git'
import { runGit, runGitOrEmpty } from './git'

const ZERO_SHA = '0'.repeat(40)

const GITLINK_MODE = '160000'

type Deletion = { mode: string; path: string }

const nulLinesOf = (output: string): string[] =>
  output.split('\u0000').filter((line) => line !== '')

const stdinPaths = (paths: readonly string[]): string =>
  paths.map((path) => `${path}\u0000`).join('')

const isDirectory = async (path: string): Promise<boolean> =>
  lstat(path).then(
    (stats) => stats.isDirectory(),
    () => false,
  )

export const createCheckpoint = async (args: {
  deps: DaemonOpsDeps
  op: GitCheckpointCreateOp
}): Promise<GitCheckpointCreated> => {
  const toplevel = await toplevelOf({ deps: args.deps, repoPath: args.op.repoPath })
  if (toplevel === undefined) return { state: 'not-a-repo' }
  const git: Git = { deps: args.deps, repoPath: toplevel }
  const commit = await snapshotCommit({ ...git, headline: 'atlas checkpoint' })
  await runGit({ deps: args.deps, repoPath: toplevel, argv: ['update-ref', args.op.ref, commit] })
  const pruned = await pruneRefs({ ...git, ref: args.op.ref, keep: args.op.keep })
  return { state: 'created', repoPath: toplevel, commit, pruned }
}

export const listCheckpoints = async (args: {
  deps: DaemonOpsDeps
  op: GitCheckpointListOp
}): Promise<GitCheckpointList> => {
  const toplevel = await toplevelOf({ deps: args.deps, repoPath: args.op.repoPath })
  if (toplevel === undefined) return { refs: [] }
  return { refs: await refsUnder({ deps: args.deps, repoPath: toplevel, prefix: args.op.prefix }) }
}

const existingCommitOf = async (args: Git & { ref: string }): Promise<string | undefined> => {
  try {
    return await commitOf(args)
  } catch (error) {
    if (error instanceof CallFailureError && error.failure.code === ECallFailure.NotFound)
      return undefined
    throw error
  }
}

const ensureBackup = async (
  args: Git & { backupRef: string },
): Promise<{ commit: string; snapshot: string }> => {
  const snapshot = await snapshotCommit({ ...args, headline: 'atlas rewind backup' })
  const existing = await existingCommitOf({ ...args, ref: args.backupRef })
  if (existing !== undefined) return { commit: existing, snapshot }
  try {
    await runGit({
      deps: args.deps,
      repoPath: args.repoPath,
      argv: ['update-ref', args.backupRef, snapshot, ZERO_SHA],
    })
    return { commit: snapshot, snapshot }
  } catch (error) {
    const raced = await existingCommitOf({ ...args, ref: args.backupRef })
    if (raced === undefined) throw error
    return { commit: raced, snapshot }
  }
}

const removeEmptyParents = async (args: { root: string; entry: string }): Promise<void> => {
  let dir = dirname(args.entry)
  while (dir !== args.root && dir.startsWith(args.root)) {
    const entries = await readdir(dir)
    if (entries.length > 0) return
    await rmdir(dir)
    dir = dirname(dir)
  }
}

const removeExtras = async (args: Git & { deletions: readonly Deletion[] }): Promise<string[]> => {
  for (const deletion of args.deletions) {
    const entry = join(args.repoPath, deletion.path)
    await unlink(entry)
    await removeEmptyParents({ root: args.repoPath, entry })
  }
  return args.deletions.map((deletion) => deletion.path)
}

const deletionsOf = async (
  args: Git & { checkpointTree: string; currentTree: string },
): Promise<Deletion[]> => {
  const tokens = nulLinesOf(
    await runGit({
      deps: args.deps,
      repoPath: args.repoPath,
      argv: [
        'diff-tree',
        '-r',
        '-z',
        '--raw',
        '--no-renames',
        '--diff-filter=A',
        args.checkpointTree,
        args.currentTree,
      ],
    }),
  )
  const deletions: Deletion[] = []
  for (let index = 0; index + 1 < tokens.length; index += 2) {
    const header = tokens[index]
    const path = tokens[index + 1]
    if (header === undefined || path === undefined || !header.startsWith(':')) break
    deletions.push({ mode: header.split(' ')[1] ?? '', path })
  }
  return deletions
}

const assertDeletable = async (args: Git & { deletions: readonly Deletion[] }): Promise<void> => {
  for (const deletion of args.deletions) {
    const nested =
      deletion.mode === GITLINK_MODE || (await isDirectory(join(args.repoPath, deletion.path)))
    if (!nested) continue
    throw new CallFailureError({
      code: ECallFailure.InvalidInput,
      message: `cannot rewind: ${deletion.path} is a nested repository or a directory; remove it, or rewind the chat only`,
    })
  }
}

const changedFiles = async (args: Git & { fromTree: string; toTree: string }): Promise<string[]> =>
  nulLinesOf(
    await runGit({
      deps: args.deps,
      repoPath: args.repoPath,
      argv: ['diff-tree', '-r', '--name-only', '-z', '--no-renames', args.fromTree, args.toTree],
    }),
  )

const ignoredAmong = async (args: Git & { paths: readonly string[] }): Promise<string[]> => {
  if (args.paths.length === 0) return []
  const output = await runGitOrEmpty({
    deps: args.deps,
    repoPath: args.repoPath,
    argv: ['check-ignore', '--no-index', '-z', '--stdin'],
    cwd: args.repoPath,
    stdin: stdinPaths(args.paths),
  })
  return nulLinesOf(output)
}

const onDisk = async (args: { paths: readonly string[]; repoPath: string }): Promise<string[]> => {
  const present: string[] = []
  for (const path of args.paths) {
    const exists = await lstat(join(args.repoPath, path)).then(
      () => true,
      () => false,
    )
    if (exists) present.push(path)
  }
  return present
}

const dropIgnoredFromIndex = async (args: Git & { index: string }): Promise<void> => {
  const env = { GIT_INDEX_FILE: args.index }
  const tracked = nulLinesOf(
    await runGit({
      deps: args.deps,
      repoPath: args.repoPath,
      argv: ['ls-files', '-z'],
      cwd: args.repoPath,
      env,
    }),
  )
  const ignored = await ignoredAmong({ deps: args.deps, repoPath: args.repoPath, paths: tracked })
  const kept = await onDisk({ repoPath: args.repoPath, paths: ignored })
  if (kept.length === 0) return
  await runGit({
    deps: args.deps,
    repoPath: args.repoPath,
    argv: ['update-index', '--force-remove', '-z', '--stdin'],
    cwd: args.repoPath,
    env,
    stdin: stdinPaths(kept),
  })
}

const writeTree = async (args: Git & { checkpointTree: string }): Promise<void> => {
  const temp = await tempIndexOf({ deps: args.deps })
  try {
    const env = { GIT_INDEX_FILE: temp.path }
    await runGit({ ...args, argv: ['read-tree', args.checkpointTree], env })
    await dropIgnoredFromIndex({ deps: args.deps, repoPath: args.repoPath, index: temp.path })
    await runGit({
      deps: args.deps,
      repoPath: args.repoPath,
      argv: ['checkout-index', '-a', '-f'],
      cwd: args.repoPath,
      env,
    })
  } finally {
    await temp.dispose()
  }
}

export const restoreCheckpoint = async (args: {
  deps: DaemonOpsDeps
  op: GitCheckpointRestoreOp
}): Promise<GitCheckpointRestored> => {
  const toplevel = await toplevelOf({ deps: args.deps, repoPath: args.op.repoPath })
  if (toplevel === undefined) {
    throw new CallFailureError({
      code: ECallFailure.NotFound,
      message: `not a git repository: ${args.op.repoPath}`,
    })
  }
  const git: Git = { deps: args.deps, repoPath: toplevel }
  const commit = await commitOf({ ...git, ref: args.op.ref })
  const message = await runGit({
    deps: args.deps,
    repoPath: toplevel,
    argv: ['log', '-1', '--format=%B', commit],
  })
  const recorded = worktreeOfMessage(message)
  if (recorded !== toplevel) {
    throw new CallFailureError({
      code: ECallFailure.InvalidInput,
      message: `the checkpoint belongs to worktree ${recorded ?? '(unknown)'}, not ${toplevel}`,
    })
  }
  const checkpointTree = await treeOf({ ...git, commit })
  const backup = await ensureBackup({ ...git, backupRef: args.op.backupRef })
  const currentTree = await treeOf({ ...git, commit: backup.snapshot })
  const deletions = await deletionsOf({ ...git, checkpointTree, currentTree })
  await assertDeletable({ ...git, deletions })
  const changed = await changedFiles({ ...git, fromTree: currentTree, toTree: checkpointTree })
  const removed = await removeExtras({ ...git, deletions })
  await writeTree({ ...git, checkpointTree })
  await pruneRefs({ ...git, ref: args.op.backupRef, keep: args.op.keep })
  return {
    repoPath: toplevel,
    backupRef: args.op.backupRef,
    backupCommit: backup.commit,
    written: Math.max(0, changed.length - removed.length),
    removed: removed.length,
  }
}
