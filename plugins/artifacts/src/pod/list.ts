import {
  EToolEffect,
  messageOf,
  SchemaTool,
  TAKES_NO_PATHS,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'

import { listOf, mapPool } from './pod'
import { artifactFolderOf, artifactsRootOf, homeOf } from './root'
import { listInputSchema } from './schema'

const description = [
  'List every artifact this account owns, with its fixed URL and the local folder that holds its files.',
  'A name with no local folder has no work in this sandbox yet: run artifact_pull with that name to bring its live source back.',
].join(' ')

export class ArtifactListTool extends SchemaTool<typeof listInputSchema> {
  readonly name = 'artifact_list'
  readonly description = description
  readonly effect = EToolEffect.Read
  override readonly isConcurrencySafe = (): boolean => true
  override readonly pathFields = TAKES_NO_PATHS
  readonly inputSchema = listInputSchema

  constructor(private readonly ctx: PluginPodContext) {
    super()
  }

  protected override async run({
    projectDirectory,
    homeDirectory,
    signal,
  }: ToolRun<typeof listInputSchema>): Promise<ToolOutcome> {
    let artifacts
    try {
      artifacts = await this.ctx.control.artifacts.list()
    } catch (error) {
      return { ok: false, reason: messageOf(error) }
    }

    const root = artifactsRootOf({
      projectDirectory,
      homeDirectory: homeOf({ projectDirectory, homeDirectory }),
    })
    const rows = await mapPool({
      items: artifacts,
      concurrency: 4,
      run: async (artifact) => {
        const folder = artifactFolderOf({ root, name: artifact.name })
        const held = await listOf({ ctx: this.ctx, path: folder, signal })
        return { name: artifact.name, url: artifact.url, folder: held.ok ? folder : null }
      },
    })

    if (rows.length === 0) {
      return {
        ok: true,
        output: { artifacts: [] },
        modelText:
          'This account has no artifacts. Run artifact_create with a new name to make one.',
      }
    }

    return {
      ok: true,
      output: { artifacts: rows },
      modelText: rows
        .map((row) => `${row.name}  ${row.url}  ${row.folder ?? 'no local folder'}`)
        .join('\n'),
    }
  }
}
