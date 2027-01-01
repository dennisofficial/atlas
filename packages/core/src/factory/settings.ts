import { z } from 'zod'

export enum EMergePolicy {
  Manual = 'manual',
  WhenGreen = 'when-green',
}

export const DEFAULT_OPEN_WORK_LIMIT = 3
export const MAX_OPEN_WORK_LIMIT = 50

export const FACTORY_MERGE_POLICY_SETTING = 'web.factory.mergePolicy'

export const factorySettingsSchema = z.object({
  enabled: z.boolean(),
  mergePolicies: z.record(z.string(), z.enum(EMergePolicy)),
})

export type FactorySettings = z.infer<typeof factorySettingsSchema>

export type RepositoryPolicy = { repo: string; policy: EMergePolicy }

export const factorySettingsOf = (stored: unknown): FactorySettings | null => {
  const parsed = factorySettingsSchema.safeParse(stored)
  return parsed.success ? parsed.data : null
}

export const repositoryPoliciesOf = (args: {
  repos: readonly string[]
  settings: FactorySettings | null
}): RepositoryPolicy[] =>
  args.repos.map((repo) => ({
    repo,
    policy: args.settings?.mergePolicies[repo] ?? EMergePolicy.Manual,
  }))
