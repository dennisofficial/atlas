import {
  EToolEffect,
  messageOf,
  SchemaTool,
  TAKES_NO_PATHS,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import type { PluginPodContext, PodArtifact } from '@dltech/atlas-plugin-sdk'

import { listOf } from './pod'
import { artifactFolderOf, artifactsRootOf, homeOf } from './root'
import { deleteInputSchema } from './schema'

const description = [
  'Delete an artifact this account owns, whichever session or project made it; artifact_list names them all.',
  'It removes the published files, the source and the data store, and its URL stops serving at once. It cannot be undone.',
  'A later artifact_create with the same name gets a new URL. A local folder in this sandbox stays as it is.',
].join(' ')

export class ArtifactDeleteTool extends SchemaTool<typeof deleteInputSchema> {
  readonly name = 'artifact_delete'
  readonly description = description
  readonly effect = EToolEffect.Write
  override readonly pathFields = TAKES_NO_PATHS
  readonly inputSchema = deleteInputSchema

  constructor(private readonly ctx: PluginPodContext) {
    super()
  }

  protected override async run({
    input,
    projectDirectory,
    homeDirectory,
    signal,
  }: ToolRun<typeof deleteInputSchema>): Promise<ToolOutcome> {
    let deleted: PodArtifact
    try {
      deleted = await this.ctx.control.artifacts.delete({ name: input.name })
    } catch (error) {
      return { ok: false, reason: messageOf(error) }
    }

    const root = artifactsRootOf({
      projectDirectory,
      homeDirectory: homeOf({ projectDirectory, homeDirectory }),
    })
    const folder = artifactFolderOf({ root, name: input.name })
    const held = await listOf({ ctx: this.ctx, path: folder, signal })
    const localNote = held.ok
      ? ` The local folder ${folder} still holds its files; remove it if you no longer need them.`
      : ''

    return {
      ok: true,
      output: { name: deleted.name, url: deleted.url, folder: held.ok ? folder : null },
      modelText: `Deleted ${deleted.name}: its published files, source and data are gone, and ${deleted.url} no longer serves.${localNote}`,
    }
  }
}
