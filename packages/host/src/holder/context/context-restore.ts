import type { ContextContentStore, ContextFileRow } from '@dltech/atlas-control'

import type { DaemonFileSystemPort } from '../../calls/ports/filesystem'
import { contextFilePathOf } from './daemon-context'

const PRESIGN_GET_TTL_MS = 60 * 60 * 1000

export type ContextRestoreFailure = { path: string; digest: string | null; error: unknown }

export type ContextRestore = {
  restored: string[]
  missing: string[]
  failures: ContextRestoreFailure[]
}

const isObjectGone = async (args: {
  content: ContextContentStore
  digest: string
}): Promise<boolean> => {
  const exists = await args.content.exists({ hash: args.digest }).catch(() => true)
  return !exists
}

export const restoreContextRows = async (args: {
  rows: readonly ContextFileRow[]
  root: string
  files: DaemonFileSystemPort
  content: ContextContentStore
  stopped(): boolean
}): Promise<ContextRestore> => {
  const restored: string[] = []
  const missing: string[] = []
  const failures: ContextRestoreFailure[] = []
  for (const row of args.rows) {
    if (row.digest === null) continue
    if (args.stopped()) {
      failures.push({ path: row.path, digest: row.digest, error: new Error('the restore stopped') })
      continue
    }
    try {
      const url = await args.content.presignGet({
        hash: row.digest,
        ttlMs: PRESIGN_GET_TTL_MS,
      })
      await args.files.fetchToFile({
        url,
        path: contextFilePathOf({ root: args.root, path: row.path }),
        size: row.size,
      })
      restored.push(row.path)
    } catch (error: unknown) {
      if (await isObjectGone({ content: args.content, digest: row.digest })) {
        missing.push(row.path)
        continue
      }
      failures.push({ path: row.path, digest: row.digest, error })
    }
  }
  return { restored, missing, failures }
}
