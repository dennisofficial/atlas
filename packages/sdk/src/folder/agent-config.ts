import { join } from 'node:path'

import type { ProviderOptions } from '@dltech/atlas-core'

import type { ModelSource } from '../types'
import { importDefault, isFile } from './files'

export type AgentConfig = {
  /** The model, a gateway model id, or a function that returns one. */
  model: ModelSource
  /** Provider options sent on every model call, for example gateway `user` and `tags`. */
  providerOptions?: ProviderOptions | undefined
}

export const defineAgent = (config: AgentConfig): AgentConfig => config

export const CONFIG_FILES = ['agent.ts', 'agent.js', 'agent.mjs'] as const

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const modelOf = (value: unknown, path: string): ModelSource => {
  if (value === undefined || value === '')
    throw new Error(`${path} must default-export defineAgent({ model })`)
  if (typeof value === 'string' || typeof value === 'function' || isRecord(value))
    return value as ModelSource
  throw new Error(`${path} has a model that is not a model id, a model or a function`)
}

const providerOptionsOf = (value: unknown, path: string): ProviderOptions | undefined => {
  if (value === undefined) return undefined
  if (isRecord(value)) return value as ProviderOptions
  throw new Error(`${path} has providerOptions that are not an object`)
}

export const readAgentConfig = async (directory: string): Promise<AgentConfig | undefined> => {
  const present: string[] = []
  for (const name of CONFIG_FILES) {
    if (await isFile(join(directory, name))) present.push(name)
  }
  const name = present[0]
  if (name === undefined) return undefined
  if (present.length > 1)
    throw new Error(`${directory} has more than one agent config: ${present.join(', ')}`)

  const path = join(directory, name)
  const value = await importDefault(path)
  if (!isRecord(value)) throw new Error(`${path} must default-export defineAgent({ model })`)

  const providerOptions = providerOptionsOf(value['providerOptions'], path)
  return {
    model: modelOf(value['model'], path),
    ...(providerOptions === undefined ? {} : { providerOptions }),
  }
}
