import { tool, type ToolSet } from 'ai'

import type { ToolDeclaration } from '@dltech/atlas-core'

import { OPENAI_PROVIDER_ID } from './provider-ids'
import { providerSafeSchema } from './vacuous-property-names'

export const toToolSet = (args: {
  declarations: readonly ToolDeclaration[]
  omittedTools?: ReadonlySet<string> | undefined
}): ToolSet =>
  Object.fromEntries(
    args.declarations.map((declaration) => [
      declaration.name,
      tool({
        description: declaration.description,
        strict: false,
        inputSchema: providerSafeSchema({
          inputSchema: declaration.inputSchema,
          rawJsonSchema: declaration.jsonSchema,
        }),
        ...(args.omittedTools?.has(declaration.name) === true
          ? { providerOptions: { [OPENAI_PROVIDER_ID]: { omitFromRequestTools: true } } }
          : {}),
      }),
    ]),
  )
