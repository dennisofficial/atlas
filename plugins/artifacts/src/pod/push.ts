import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'

import { listOf } from './pod'
import { pushArtifact } from './publish'
import { artifactFolderOf, artifactsRootOf, homeOf } from './root'
import { pushInputSchema } from './schema'

const description = [
  'Publish the artifact folder for name, and make it live at its fixed URL at once.',
  'The folder is <artifacts root>/<name>, where artifact_create put it, and it is never inside this session\u2019s repository.',
  'Review files before publication. Set publish.include and publish.exclude in artifact.json to adjust file selection.',
  'An optional build runs before upload. A failed build publishes nothing and returns the log.',
  'A push never mints a URL, so an unknown name is refuted: run artifact_create first, or artifact_pull to work on the live source.',
  'When another session published a newer version first, pull it, reapply your change and push again.',
].join(' ')

export class ArtifactPushTool extends SchemaTool<typeof pushInputSchema> {
  readonly name = 'artifact_push'
  readonly description = description
  readonly effect = EToolEffect.Write
  override readonly pathFields = TAKES_NO_PATHS
  readonly inputSchema = pushInputSchema

  constructor(private readonly ctx: PluginPodContext) {
    super()
  }

  protected override async run({
    input,
    projectDirectory,
    homeDirectory,
    signal,
  }: ToolRun<typeof pushInputSchema>): Promise<ToolOutcome> {
    const root = artifactsRootOf({
      projectDirectory,
      homeDirectory: homeOf({ projectDirectory, homeDirectory }),
    })
    const folder = artifactFolderOf({ root, name: input.name })

    const existing = await listOf({ ctx: this.ctx, path: folder, signal })
    if (!existing.ok) {
      return {
        ok: false,
        reason: `${folder} does not exist, so there is nothing to push. Run artifact_create with name ${input.name} to start it, or artifact_pull with name ${input.name} to bring the live source back.`,
      }
    }

    const pushed = await pushArtifact({ ctx: this.ctx, folder, name: input.name, signal })
    if (!pushed.ok) return { ok: false, reason: pushed.reason }

    const counts = pushed.built
      ? `${pushed.sourceFiles} source files and ${pushed.distFiles} built files`
      : `${pushed.sourceFiles} files, served as they are`

    return {
      ok: true,
      output: {
        name: pushed.artifact.name,
        url: pushed.artifact.url,
        subdomain: pushed.artifact.subdomain,
        version: pushed.version,
        folder,
        sourceFiles: pushed.sourceFiles,
        distFiles: pushed.distFiles,
      },
      modelText: `Pushed ${counts} of ${pushed.artifact.name} as version ${pushed.version}; it is live at ${pushed.artifact.url}.`,
    }
  }
}
