import { join } from 'node:path'

import { exceededBy, type ManifestEntry } from '@dltech/atlas-artifacts'
import { messageOf } from '@dltech/atlas-core'
import type { PluginPodContext, PodArtifact } from '@dltech/atlas-plugin-sdk'

import { runBuild, type BuildOutcome } from './build'
import type { DaemonCall } from './pod'
import { captureAndUploadPreview } from './preview'
import { distPathsOf, entriesOf, selectableOf, sourcePathsOf } from './source'
import { specOf } from './spec'
import { uploadsOf } from './uploads'

export type PushOutcome =
  | {
      ok: true
      artifact: PodArtifact
      version: number
      sourceFiles: number
      distFiles: number
      built: boolean
    }
  | { ok: false; reason: string }

const refusalOf = (args: { name: string; message: string }): string =>
  /reapply/i.test(args.message)
    ? `A newer version of ${args.name} is already live, so this push changed nothing (${args.message}). Run artifact_pull with name ${args.name}, reapply your change on top of it and push again.`
    : args.message

const distEntriesOf = async (args: {
  ctx: PluginPodContext
  folder: string
  outDir: string
  signal: AbortSignal
}): Promise<DaemonCall<readonly ManifestEntry[]>> => {
  const distPaths = await distPathsOf({
    ctx: args.ctx,
    folder: args.folder,
    outDir: args.outDir,
    signal: args.signal,
  })
  if (!distPaths.ok) return distPaths
  if (distPaths.value.length === 0) {
    return {
      ok: false,
      reason: `build.outDir ${args.outDir} is empty after the build. Nothing was pushed.`,
    }
  }
  return await entriesOf({
    ctx: args.ctx,
    folder: join(args.folder, args.outDir),
    paths: distPaths.value,
    tree: 'dist',
    signal: args.signal,
  })
}

export const pushArtifact = async (args: {
  ctx: PluginPodContext
  folder: string
  name: string
  signal: AbortSignal
}): Promise<PushOutcome> => {
  const read = await specOf({ ctx: args.ctx, folder: args.folder, signal: args.signal })
  if (!read.ok) return read

  const listed = await sourcePathsOf({ ctx: args.ctx, folder: args.folder, signal: args.signal })
  if (!listed.ok) return listed

  const selected = selectableOf({ paths: listed.value, spec: read.spec })
  if (selected.length === 0) {
    return {
      ok: false,
      reason: `No file in ${args.folder} is publishable, so nothing was pushed: there is nothing there, or everything there is excluded (.env*, node_modules, .git).`,
    }
  }

  const source = await entriesOf({
    ctx: args.ctx,
    folder: args.folder,
    paths: selected,
    tree: 'src',
    signal: args.signal,
  })
  if (!source.ok) return source

  let build: BuildOutcome | null = null
  let dist: readonly ManifestEntry[] = []

  if (read.spec.build !== undefined) {
    build = await runBuild({
      ctx: args.ctx,
      folder: args.folder,
      build: read.spec.build,
      signal: args.signal,
    })
    if (!build.ok) {
      return { ok: false, reason: `${build.failure}. Nothing was pushed.\n\n${build.log}` }
    }

    const found = await distEntriesOf({
      ctx: args.ctx,
      folder: args.folder,
      outDir: read.spec.build.outDir,
      signal: args.signal,
    })
    if (!found.ok) return found
    dist = found.value
  }

  const entries = [...source.value, ...dist]
  const exceeded = exceededBy(entries)
  if (exceeded !== null) {
    return { ok: false, reason: `This push is too large (${exceeded.reason}). Nothing was pushed.` }
  }

  try {
    const begun = await args.ctx.control.artifacts.beginPublish({
      name: args.name,
      files: entries,
    })
    const uploaded = await uploadsOf({
      ctx: args.ctx,
      folder: args.folder,
      outDir: read.spec.build?.outDir,
      uploads: begun.uploads,
      entries,
      signal: args.signal,
    })
    if (!uploaded.ok) return uploaded

    const committed = await args.ctx.control.artifacts.commitPublish({
      artifactId: begun.artifactId,
      version: begun.version,
      ...(read.raw === undefined ? {} : { spec: read.raw }),
      ...(build === null ? {} : { log: build.log, durationMs: build.durationMs }),
    })

    if (begun.previewUploadUrl !== undefined) {
      await captureAndUploadPreview({
        ctx: args.ctx,
        url: committed.url,
        uploadUrl: begun.previewUploadUrl,
        signal: args.signal,
      })
    }

    return {
      ok: true,
      artifact: committed,
      version: begun.version,
      sourceFiles: source.value.length,
      distFiles: dist.length,
      built: build !== null,
    }
  } catch (error) {
    return { ok: false, reason: refusalOf({ name: args.name, message: messageOf(error) }) }
  }
}
