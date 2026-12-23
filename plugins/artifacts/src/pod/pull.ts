import { dirname, join } from 'node:path'

import { isHardExcluded } from '@dltech/atlas-artifacts'
import {
  EToolEffect,
  messageOf,
  SchemaTool,
  TAKES_NO_PATHS,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'

import { execCommand, listOf, mapPool, mkdirP, removePath, type DaemonCall } from './pod'
import { UPLOAD_CONCURRENCY } from './source'
import { artifactFolderOf, artifactsRootOf, homeOf } from './root'
import { pullInputSchema } from './schema'

const description = [
  'Replace the local artifact folder for name with the live source of that artifact, as it was last pushed.',
  'It is the way to continue an artifact from another session, and it never restores build output or dependencies.',
  'The folder is <artifacts root>/<name>; whatever it held before is removed, so edit the files there and run artifact_push with the same name to publish again.',
  'An artifact with no published version has nothing to pull, so run artifact_create for a new name.',
].join(' ')

const shellQuote = (value: string): string => `'${value.replaceAll("'", "'\\''")}'`

const downloadOne = async (args: {
  ctx: PluginPodContext
  folder: string
  path: string
  url: string
}): Promise<DaemonCall<null>> => {
  if (args.path.length === 0 || isHardExcluded({ path: args.path })) {
    return {
      ok: false,
      reason: `the export names ${args.path}, which is not a path inside the folder`,
    }
  }
  const target = join(args.folder, args.path)
  const made = await mkdirP({ ctx: args.ctx, path: dirname(target) })
  if (!made.ok) return made

  const fetched = await execCommand({
    ctx: args.ctx,
    command: `curl -fsS -o ${shellQuote(target)} ${shellQuote(args.url)}`,
    cwd: args.folder,
  })
  if (!fetched.ok) return fetched
  if (fetched.value.exitCode !== 0) {
    return {
      ok: false,
      reason: `downloading ${args.path} failed with exit code ${fetched.value.exitCode ?? 'none'}`,
    }
  }
  return { ok: true, value: null }
}

export class ArtifactPullTool extends SchemaTool<typeof pullInputSchema> {
  readonly name = 'artifact_pull'
  readonly description = description
  readonly effect = EToolEffect.Write
  override readonly pathFields = TAKES_NO_PATHS
  readonly inputSchema = pullInputSchema

  constructor(private readonly ctx: PluginPodContext) {
    super()
  }

  protected override async run({
    input,
    projectDirectory,
    homeDirectory,
    signal,
  }: ToolRun<typeof pullInputSchema>): Promise<ToolOutcome> {
    const root = artifactsRootOf({
      projectDirectory,
      homeDirectory: homeOf({ projectDirectory, homeDirectory }),
    })
    const folder = artifactFolderOf({ root, name: input.name })

    let files: readonly { path: string; url: string }[]
    try {
      files = await this.ctx.control.artifacts.source({ name: input.name })
    } catch (error) {
      return { ok: false, reason: messageOf(error) }
    }

    if (files.length === 0) {
      return {
        ok: false,
        reason: `${input.name} has no published source to pull. Run artifact_create with a new name, or artifact_push if the folder already holds this artifact.`,
      }
    }

    const held = await listOf({ ctx: this.ctx, path: folder, signal })
    if (held.ok) {
      const removed = await removePath({ ctx: this.ctx, path: folder, signal })
      if (!removed.ok) return { ok: false, reason: `could not clear ${folder}: ${removed.reason}` }
    }

    const made = await mkdirP({ ctx: this.ctx, path: folder, signal })
    if (!made.ok) return { ok: false, reason: `could not create ${folder}: ${made.reason}` }

    const downloads = await mapPool({
      items: files,
      concurrency: UPLOAD_CONCURRENCY,
      run: (file) => downloadOne({ ctx: this.ctx, folder, path: file.path, url: file.url }),
    })
    const refused = downloads.find((one) => !one.ok)
    if (refused !== undefined && !refused.ok) return { ok: false, reason: refused.reason }

    return {
      ok: true,
      output: { name: input.name, folder, files: files.length },
      modelText: `Pulled ${files.length} source files of ${input.name} into ${folder}, replacing whatever the folder held. Edit them there and run artifact_push with name ${input.name} to publish again at the same URL.`,
    }
  }
}
