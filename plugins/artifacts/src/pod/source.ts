import { join } from 'node:path'

import {
  contentTypeOf,
  isHardExcluded,
  selectedByPolicy,
  selectionPolicyOf,
  type ArtifactSpec,
  type ManifestEntry,
  type ManifestTree,
} from '@dltech/atlas-artifacts'
import { EExecOutcome } from '@dltech/atlas-protocol'

import { digestOf, execCommand, mapPool, runText, type DaemonCall, type PodCtx } from './pod'

export const UPLOAD_CONCURRENCY = 8

const underPath = (args: { directory: string; path: string }): boolean =>
  args.path === args.directory || args.path.startsWith(`${args.directory}/`)

const splitNul = (text: string): readonly string[] =>
  text.split('\0').filter((path) => path.length > 0)

const withoutDot = (path: string): string => (path.startsWith('./') ? path.slice(2) : path)

export const sourcePathsOf = async (args: {
  ctx: PodCtx
  folder: string
  signal: AbortSignal
}): Promise<DaemonCall<readonly string[]>> => {
  const inside = await execCommand({
    ctx: args.ctx,
    command: 'git rev-parse --is-inside-work-tree',
    cwd: args.folder,
    signal: args.signal,
  })
  const tracked =
    inside.ok && inside.value.outcome === EExecOutcome.Exited && inside.value.exitCode === 0

  if (tracked) {
    const listed = await runText({
      ctx: args.ctx,
      command: 'git ls-files --cached --others --exclude-standard -z',
      cwd: args.folder,
      signal: args.signal,
    })
    if (!listed.ok) return listed
    return { ok: true, value: splitNul(listed.value.output) }
  }

  const found = await runText({
    ctx: args.ctx,
    command: 'find . -type f -print0',
    cwd: args.folder,
    signal: args.signal,
  })
  if (!found.ok) return found
  return { ok: true, value: splitNul(found.value.output).map(withoutDot) }
}

export const selectableOf = (args: {
  paths: readonly string[]
  spec: ArtifactSpec
}): readonly string[] => {
  const policy = selectionPolicyOf(args.spec)
  const outDir = args.spec.build?.outDir
  return args.paths.filter(
    (path) =>
      selectedByPolicy({ path, policy, fromGit: true }) &&
      (outDir === undefined || !underPath({ directory: outDir, path })),
  )
}

const entryOf = async (args: {
  ctx: PodCtx
  folder: string
  path: string
  tree: ManifestTree
  signal: AbortSignal
}): Promise<DaemonCall<ManifestEntry>> => {
  const dig = await digestOf({
    ctx: args.ctx,
    path: join(args.folder, args.path),
    signal: args.signal,
  })
  if (!dig.ok) return { ok: false, reason: `${args.path}: ${dig.reason}` }
  return {
    ok: true,
    value: {
      path: args.path,
      tree: args.tree,
      sha256: dig.value.sha256,
      size: dig.value.size,
      type: contentTypeOf(args.path),
    },
  }
}

export const entriesOf = async (args: {
  ctx: PodCtx
  folder: string
  paths: readonly string[]
  tree: ManifestTree
  signal: AbortSignal
}): Promise<DaemonCall<readonly ManifestEntry[]>> => {
  const found = await mapPool({
    items: args.paths,
    concurrency: UPLOAD_CONCURRENCY,
    run: (path) =>
      entryOf({
        ctx: args.ctx,
        folder: args.folder,
        path,
        tree: args.tree,
        signal: args.signal,
      }),
  })
  const refused = found.find((one) => !one.ok)
  if (refused !== undefined && !refused.ok) return refused
  return { ok: true, value: found.flatMap((one) => (one.ok ? [one.value] : [])) }
}

export const distPathsOf = async (args: {
  ctx: PodCtx
  folder: string
  outDir: string
  signal: AbortSignal
}): Promise<DaemonCall<readonly string[]>> => {
  const found = await runText({
    ctx: args.ctx,
    command: 'find . -type f -print0',
    cwd: join(args.folder, args.outDir),
    signal: args.signal,
  })
  if (!found.ok) {
    return { ok: false, reason: `build.outDir ${args.outDir} is missing: ${found.reason}` }
  }
  return {
    ok: true,
    value: splitNul(found.value.output)
      .map(withoutDot)
      .filter((path) => !isHardExcluded({ path })),
  }
}
