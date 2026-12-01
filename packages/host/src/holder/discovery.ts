import { ToolRegistry } from '@dltech/atlas-agent'
import {
  EToolEffect,
  SchemaTool,
  TAKES_NO_PATHS,
  TOOL_SEARCH_NAME,
  toolSearchAnswerOf,
  toolSearchInputSchema,
  type ToolDeclaration,
  type ToolDefinition,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'

const SEARCH_DESCRIPTION = [
  'Find a tool that is available but not loaded, without spending prompt space on every schema.',
  'Pass one or two words from the tool name or from what it does. It answers with up to 5 matching tools and makes them callable on your next step.',
  'An empty query, or a query that matches nothing, lists every deferred tool name by group, and makes none of them callable.',
  'Then call the tool directly by its name.',
].join(' ')

export class ToolSearchTool extends SchemaTool<typeof toolSearchInputSchema> {
  readonly name = TOOL_SEARCH_NAME
  readonly description = SEARCH_DESCRIPTION
  readonly effect = EToolEffect.Read
  readonly inputSchema = toolSearchInputSchema
  override readonly pathFields = TAKES_NO_PATHS
  override readonly isConcurrencySafe = (): boolean => true
  private readonly declarations: () => readonly ToolDeclaration[]

  constructor(declarations: () => readonly ToolDeclaration[]) {
    super()
    this.declarations = declarations
  }

  protected override async run({
    input,
  }: ToolRun<typeof toolSearchInputSchema>): Promise<ToolOutcome> {
    const answer = toolSearchAnswerOf({
      declarations: this.declarations(),
      query: input.query,
    })
    return {
      ok: true,
      output: { text: answer.text },
      modelText: answer.text,
      ...(answer.discoveredTools.length === 0 ? {} : { discoveredTools: answer.discoveredTools }),
    }
  }
}

export class DiscoveryToolsRegistry extends ToolRegistry {
  private readonly search: ToolSearchTool

  constructor(private readonly base: ToolRegistry) {
    super()
    this.search = new ToolSearchTool(() => this.base.declarations())
  }

  declarations(): readonly ToolDeclaration[] {
    return [...this.base.declarations(), this.search]
  }

  find(name: string): ToolDefinition | undefined {
    return name === TOOL_SEARCH_NAME ? this.search : this.base.find(name)
  }
}

export const withDiscoveryTools = (registry: ToolRegistry): ToolRegistry =>
  new DiscoveryToolsRegistry(registry)
