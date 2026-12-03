import { join } from 'node:path'

import type { ManifestEntry, ManifestTree } from '@dltech/atlas-artifacts'

import { digestOf, mapPool, putFileTo, type DaemonCall, type PodCtx } from './pod'
import { UPLOAD_CONCURRENCY } from './source'

type Upload = { path: string; tree: ManifestTree; url: string }

const localPathOf = (args: { folder: string; outDir: string | undefined; upload: Upload }) =>
  args.upload.tree === 'dist' && args.outDir !== undefined
    ? join(args.folder, args.outDir, args.upload.path)
    : join(args.folder, args.upload.path)

export const uploadsOf = async (args: {
  ctx: PodCtx
  folder: string
  outDir: string | undefined
  uploads: readonly Upload[]
  entries: readonly ManifestEntry[]
  signal: AbortSignal
}): Promise<DaemonCall<null>> => {
  const sizes = new Map(args.entries.map((entry) => [`${entry.tree}:${entry.path}`, entry.size]))
  const sent = await mapPool({
    items: args.uploads,
    concurrency: UPLOAD_CONCURRENCY,
    run: async (upload): Promise<DaemonCall<unknown>> => {
      const path = localPathOf({ folder: args.folder, outDir: args.outDir, upload })
      const known = sizes.get(`${upload.tree}:${upload.path}`)
      const size =
        known === undefined
          ? await digestOf({ ctx: args.ctx, path, signal: args.signal })
          : { ok: true as const, value: { size: known } }
      if (!size.ok) {
        return {
          ok: false,
          reason: `the server asked for ${upload.tree}/${upload.path}, and ${path} could not be read: ${size.reason}`,
        }
      }
      return await putFileTo({
        ctx: args.ctx,
        path,
        url: upload.url,
        size: size.value.size,
        signal: args.signal,
      })
    },
  })
  const refused = sent.find((one) => !one.ok)
  if (refused !== undefined && !refused.ok) return refused
  return { ok: true, value: null }
}
