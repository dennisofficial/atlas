import { join } from 'node:path'

import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'

import { listOf, messageOf, mkdirP, writeTextOf } from './pod'
import { pushArtifact } from './publish'
import { artifactFolderOf, artifactsRootOf, homeOf } from './root'
import { createInputSchema } from './schema'

const description = [
  'Create a new artifact and publish its starter page at once, so its fixed URL is live when this returns.',
  'An artifact is a small public app at a fixed URL, and its files live in one folder under the artifacts root, never inside this session\u2019s repository.',
  'name is a lowercase slug of 1 to 48 letters, digits and dashes, and it is the folder name and the link, so it must be new.',
  'The folder keeps any index.html it already holds; a starter page is written only when it has none.',
  'After this call, edit the files in the returned folder and run artifact_push with the same name. Static HTML needs nothing else.',
  'Add artifact.json only to opt in: a build block for a bundler, or runtime "worker" with worker.main under _worker/ for server code.',
  'Every page has window.atlas.storage.get/set/delete/list, a JSON store shared by every visitor; artifact_data reads or seeds it.',
].join(' ')

const starterOf = (name: string): string =>
  [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '  <meta charset="utf-8">',
    '  <meta name="viewport" content="width=device-width, initial-scale=1">',
    `  <title>${name}</title>`,
    '</head>',
    '<body>',
    `  <h1>${name}</h1>`,
    '  <p><code>window.atlas.storage</code> is ready: run <code>await window.atlas.storage.list()</code>.</p>',
    '</body>',
    '</html>',
    '',
  ].join('\n')

export class ArtifactCreateTool extends SchemaTool<typeof createInputSchema> {
  readonly name = 'artifact_create'
  readonly description = description
  readonly effect = EToolEffect.Write
  override readonly pathFields = TAKES_NO_PATHS
  readonly inputSchema = createInputSchema

  constructor(private readonly ctx: PluginPodContext) {
    super()
  }

  protected override async run({
    input,
    projectDirectory,
    homeDirectory,
    signal,
  }: ToolRun<typeof createInputSchema>): Promise<ToolOutcome> {
    const root = artifactsRootOf({
      projectDirectory,
      homeDirectory: homeOf({ projectDirectory, homeDirectory }),
    })
    const folder = artifactFolderOf({ root, name: input.name })

    let artifact
    try {
      artifact = await this.ctx.control.artifacts.create({ name: input.name })
    } catch (error) {
      return { ok: false, reason: messageOf(error) }
    }

    const made = await mkdirP({ ctx: this.ctx, path: folder, signal })
    if (!made.ok) return { ok: false, reason: `could not create ${folder}: ${made.reason}` }

    const listed = await listOf({ ctx: this.ctx, path: folder, signal })
    if (!listed.ok) return { ok: false, reason: `could not read ${folder}: ${listed.reason}` }

    if (!listed.value.some((entry) => entry.name === 'index.html')) {
      const written = await writeTextOf({
        ctx: this.ctx,
        path: join(folder, 'index.html'),
        content: starterOf(input.name),
        signal,
      })
      if (!written.ok)
        return { ok: false, reason: `could not write the starter page: ${written.reason}` }
    }

    const pushed = await pushArtifact({ ctx: this.ctx, folder, name: input.name, signal })
    if (!pushed.ok) {
      return {
        ok: false,
        reason: `${pushed.reason}\n\n${artifact.name} exists and its folder is ${folder}, so run artifact_push with name ${artifact.name} once the files are fixed.`,
      }
    }

    return {
      ok: true,
      output: {
        name: artifact.name,
        url: artifact.url,
        subdomain: artifact.subdomain,
        folder,
        version: pushed.version,
      },
      modelText: [
        `Created ${artifact.name} and published version ${pushed.version}; it is live at ${artifact.url}.`,
        `Its files are in ${folder}. Edit them there and run artifact_push with name ${artifact.name} to publish again.`,
      ].join('\n\n'),
    }
  }
}
