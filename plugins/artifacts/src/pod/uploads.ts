import { join } from 'node:path'

import type { ManifestEntry, ManifestTree } from '@dltech/atlas-artifacts'

import { mapPool, putFileTo, type DaemonCall, type PodCtx } from './pod'
import { UPLOAD_CONCURRENCY } from './source'

export const uploadsOf = async (args: {
  ctx: PodCtx
  folder: string
  outDir: string | undefined
  uploads: readonly { path: string; tree: ManifestTree; url: string }[]
  entries: readonly ManifestEntry[]
  signal: AbortSignal
}): Promise<DaemonCall<null>> => {
  const sizes = new Map(args.entries.map((entry) => [`${entry.tree}\0${entry.path}`, entry.size]))
  const sizeOf = (upload: { path: string; tree: ManifestTree }): number | undefined =>
    sizes.get(`${upload.tree}\0${upload.path}`) ??
    (args.outDir === undefined && upload.tree === 'dist'
      ? sizes.get(`src\0${upload.path}`)
      : undefined)
  const sent = await mapPool({
    items: args.uploads,
    concurrency: UPLOAD_CONCURRENCY,
    run: async (upload) => {
      const size = sizeOf(upload)
      if (size === undefined) {
        return {
          ok: false as const,
          reason: `the server asked for ${upload.path}, which was not read`,
        }
      }
      return await putFileTo({
        ctx: args.ctx,
        path:
          upload.tree === 'dist'
            ? join(args.folder, args.outDir ?? '', upload.path)
            : join(args.folder, upload.path),
        url: upload.url,
        size,
        signal: args.signal,
      })
    },
  })
  const refused = sent.find((one) => !one.ok)
  if (refused !== undefined && !refused.ok) return refused
  return { ok: true, value: null }
}
