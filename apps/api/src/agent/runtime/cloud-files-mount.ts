import { createHash } from 'node:crypto'

import type { FileSystemPort, ProcessPort } from '@dltech/atlas-core'
import { runInCallScope, type RemoteCalls } from '@dltech/atlas-host'
import type { LogPort } from '@dltech/atlas-observability'

import type { ProjectFilesSource } from '../config/project-files'
import type { ProjectFileOutcome, ScopedFileMount } from './project-files'
import { syncScopeKeyOf } from './sync-scope'
import { mountCheckoutFiles, mountProjectFiles } from './workspace-mounts'

type MounterArgs = {
  source: ProjectFilesSource | undefined
  userId: string
  projectId: string | null
  launchDirectory: string
  files: FileSystemPort
  processes: ProcessPort
  calls: Pick<RemoteCalls, 'ackScope'>
  log?: LogPort | undefined
}

const checkoutScopeKeyOf = (directory: string): string =>
  syncScopeKeyOf(
    `files:checkout:${createHash('sha256').update(directory).digest('hex').slice(0, 16)}`,
  )

const mountsOf = async (args: MounterArgs): Promise<readonly ScopedFileMount[]> =>
  args.source === undefined
    ? []
    : await args.source.read({ userId: args.userId, projectId: args.projectId })

export const cloudFilesMounterOf = (
  args: MounterArgs,
): ((args: { version: string }) => Promise<readonly ProjectFileOutcome[]>) => {
  return async ({ version }) => {
    const mounts = await mountsOf(args)
    const scopeKey = syncScopeKeyOf(`files:${version}`)
    let outcomes: readonly ProjectFileOutcome[] = []
    try {
      await runInCallScope({
        scopeKey,
        body: () =>
          mountProjectFiles({
            deps: { files: args.files, processes: args.processes, log: args.log },
            mounts,
            launchDirectory: args.launchDirectory,
            onMounted: (mounted) => {
              outcomes = mounted
            },
          }),
      })
    } finally {
      await args.calls.ackScope({ scopeKey }).catch(() => undefined)
    }
    return outcomes
  }
}

export const cloudCheckoutMounterOf = (
  args: MounterArgs,
): ((args: { directory: string }) => Promise<void>) | undefined => {
  if (args.source === undefined) return undefined
  return async ({ directory }) => {
    const mounts = await mountsOf(args)
    if (mounts.length === 0) return
    const scopeKey = checkoutScopeKeyOf(directory)
    try {
      await runInCallScope({
        scopeKey,
        body: () =>
          mountCheckoutFiles({
            deps: { files: args.files, processes: args.processes, log: args.log },
            mounts,
            directory,
          }),
      })
    } finally {
      await args.calls.ackScope({ scopeKey }).catch(() => undefined)
    }
  }
}
