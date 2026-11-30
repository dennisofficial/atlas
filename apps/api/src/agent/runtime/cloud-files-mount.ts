import type { FileSystemPort, ProcessPort } from '@dltech/atlas-core'
import { runInCallScope, type RemoteCalls } from '@dltech/atlas-host'
import type { LogPort } from '@dltech/atlas-observability'

import type { ProjectFilesSource } from '../config/project-files'
import type { ProjectFileOutcome } from './project-files'
import { mountProjectFiles } from './workspace-mounts'

export const cloudFilesMounterOf = (args: {
  source: ProjectFilesSource | undefined
  userId: string
  projectId: string | null
  launchDirectory: string
  files: FileSystemPort
  processes: ProcessPort
  calls: Pick<RemoteCalls, 'ackScope'>
  log?: LogPort | undefined
}): ((args: { version: string }) => Promise<readonly ProjectFileOutcome[]>) => {
  return async ({ version }) => {
    const mounts =
      args.source === undefined
        ? []
        : await args.source.read({ userId: args.userId, projectId: args.projectId })
    const scopeKey = `sync:files:${version}`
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
