import {
  EEffort,
  findCard,
  parseRef,
  UnknownModelRefError,
  type CredentialPort,
  type ModelPort,
} from '@dltech/atlas-core'
import { generatedCatalogue } from '@dltech/atlas-models'

import { AiSdkModelPort } from './ai-sdk-model-port'
import { createProviderModel } from './providers'
import { StaticKeyCredentials } from './static-key-credentials'

export class MissingCredentialsError extends Error {
  constructor() {
    super('createAgentModel needs an apiKey or a credentials port for the provider.')
    this.name = 'MissingCredentialsError'
  }
}

const DEFAULT_EFFORT = EEffort.Medium

export type CreateAgentModelArgs = {
  name: string
  effort?: EEffort | undefined
  fast?: boolean | undefined
  maxTokens?: number | undefined
  apiKey?: string | undefined
  credentials?: CredentialPort | undefined
  fetch?: typeof fetch | undefined
}

const credentialsFor = (args: CreateAgentModelArgs): CredentialPort => {
  if (args.credentials !== undefined) return args.credentials
  if (args.apiKey !== undefined) return new StaticKeyCredentials(args.apiKey)
  throw new MissingCredentialsError()
}

export const createAgentModel = (args: CreateAgentModelArgs): ModelPort => {
  const ref = parseRef(args.name)
  if (ref === undefined) throw new UnknownModelRefError({ ref: args.name })

  const effort = args.effort ?? DEFAULT_EFFORT
  const fast = args.fast ?? false
  const model = createProviderModel({
    ref,
    credentials: credentialsFor(args),
    effort: () => effort,
    fast: () => fast,
    ...(args.fetch === undefined ? {} : { fetch: args.fetch }),
  })

  return new AiSdkModelPort({
    model,
    card: () => findCard({ catalog: generatedCatalogue(), ref }),
    ...(args.maxTokens === undefined ? {} : { maxOutputTokens: args.maxTokens }),
  })
}
