import { join } from 'node:path'

import type { FileSystemPort } from '@dltech/atlas-core'

import { run } from './workspace-git'
import type { Deps } from './workspace-state'

export const STAGING_PREFIX = '.atlas-workspace-staging'
const STALE_STAGING_MINUTES = 60
const STAGING_TIMEOUT_MS = 60_000

const STAGING_SCRIPT = [
  `find "$1" -mindepth 1 -maxdepth 1 -name '${STAGING_PREFIX}*' -mmin +${STALE_STAGING_MINUTES} -exec rm -rf {} + 2>/dev/null`,
  `mktemp -d "$1/${STAGING_PREFIX}-XXXXXXXX"`,
].join('; ')

export const STAGING_SHELL = '/bin/sh'

export const stagingCommandOf = (parent: string): string[] => [
  STAGING_SHELL,
  '-c',
  STAGING_SCRIPT,
  'atlas-staging',
  parent,
]

export const makeStagingDir = async (args: {
  deps: Deps
  parent: string
}): Promise<string | null> => {
  const made = await run({
    processes: args.deps.processes,
    cmd: stagingCommandOf(args.parent),
    cwd: args.parent,
    timeoutMs: STAGING_TIMEOUT_MS,
    signal: args.deps.signal,
  })
  const path = made.output.trim().split('\n').at(-1)?.trim() ?? ''
  if (!made.ok || !path.startsWith(join(args.parent, `${STAGING_PREFIX}-`))) return null
  await args.deps.files.mkdir({ path })
  return path
}

export const isOccupied = async (args: { files: FileSystemPort; path: string }) => {
  const entries = await args.files.readDirectory({ path: args.path }).catch(() => null)
  return entries !== null && entries.length > 0
}

export const placeStagedClone = async (args: {
  files: FileSystemPort
  staging: string
  target: string
}): Promise<boolean> => {
  const placed = await args.files.rename({ from: args.staging, to: args.target }).then(
    () => true,
    () => false,
  )
  if (placed) return true
  const clonedElsewhere = await isOccupied({ files: args.files, path: args.target })
  await args.files.removeFile({ path: args.staging }).catch(() => undefined)
  return clonedElsewhere
}
