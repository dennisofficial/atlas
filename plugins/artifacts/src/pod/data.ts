import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  type JsonValue,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import type { PluginPodContext } from '@dltech/atlas-plugin-sdk'

import { messageOf } from './pod'
import { dataInputSchema, EArtifactDataAction, type SpecDataInput } from './schema'

const MAX_PRINT_CHARS = 20_000

const description = [
  'Read or change the JSON store of an artifact, the same store every page reads through window.atlas.storage.',
  'action "list" names the keys under prefix; "get" reads one key; "set" writes one key, last write wins; "delete" removes one key.',
  'Values are any JSON, and every visitor of the artifact shares them, so they are public.',
  'Use it to seed data for a page, to inspect what a page wrote, and to remove a key a page no longer needs.',
].join(' ')

const printOf = (value: JsonValue): string => {
  const text = JSON.stringify(value, null, 2) ?? 'null'
  return text.length <= MAX_PRINT_CHARS
    ? text
    : `${text.slice(0, MAX_PRINT_CHARS)}\n… truncated at ${MAX_PRINT_CHARS} characters`
}

const keyRefusal = (action: string): ToolOutcome => ({
  ok: false,
  reason: `artifact_data with action ${action} needs key`,
})

export class ArtifactDataTool extends SchemaTool<typeof dataInputSchema> {
  readonly name = 'artifact_data'
  readonly description = description
  readonly effect = EToolEffect.Write
  override readonly isConcurrencySafe = (input: SpecDataInput): boolean =>
    input.action === EArtifactDataAction.List || input.action === EArtifactDataAction.Get
  override readonly pathFields = TAKES_NO_PATHS
  readonly inputSchema = dataInputSchema

  constructor(private readonly ctx: PluginPodContext) {
    super()
  }

  protected override async run({ input }: ToolRun<typeof dataInputSchema>): Promise<ToolOutcome> {
    const data = this.ctx.control.artifacts.data

    try {
      switch (input.action) {
        case EArtifactDataAction.List: {
          const entries = await data.list({
            name: input.name,
            ...(input.prefix === undefined ? {} : { prefix: input.prefix }),
          })
          return {
            ok: true,
            output: { entries },
            modelText:
              entries.length === 0
                ? `${input.name} has no data${input.prefix === undefined ? '' : ` under ${input.prefix}`}.`
                : entries
                    .map((entry) => `${entry.key}  ${entry.size} bytes  ${entry.updatedAt}`)
                    .join('\n'),
          }
        }
        case EArtifactDataAction.Get: {
          if (input.key === undefined) return keyRefusal('get')
          const entry = await data.get({ name: input.name, key: input.key })
          if (entry === null) {
            return {
              ok: true,
              output: { entry: null },
              modelText: `${input.name} has no data at ${input.key}.`,
            }
          }
          return {
            ok: true,
            output: { entry },
            modelText: `${entry.key}  ${entry.size} bytes  ${entry.updatedAt}\n${printOf(entry.value)}`,
          }
        }
        case EArtifactDataAction.Set: {
          if (input.key === undefined) return keyRefusal('set')
          if (input.value === undefined) {
            return { ok: false, reason: 'artifact_data with action set needs value, as JSON' }
          }
          const entry = await data.set({
            name: input.name,
            key: input.key,
            value: input.value,
          })
          return {
            ok: true,
            output: { entry },
            modelText: `Set ${entry.key} in ${input.name}: ${entry.size} bytes at ${entry.updatedAt}.`,
          }
        }
        case EArtifactDataAction.Delete: {
          if (input.key === undefined) return keyRefusal('delete')
          const deleted = await data.delete({ name: input.name, key: input.key })
          return {
            ok: true,
            output: { deleted },
            modelText: deleted
              ? `Deleted ${input.key} from ${input.name}.`
              : `${input.name} had no data at ${input.key}.`,
          }
        }
      }
    } catch (error) {
      return { ok: false, reason: messageOf(error) }
    }
  }
}
