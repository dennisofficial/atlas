import type { QueryClient } from '@tanstack/react-query'

const FACTORY_PREFIX = 'factory:'

export const factoryListKeyOf = (since: string | null): string =>
  `${FACTORY_PREFIX}list:${since ?? ''}`

export const factoryKeyOf = (args: { projectId: string; since: string | null }): string =>
  `${FACTORY_PREFIX}view:${args.projectId}:${args.since ?? ''}`

export const factoryRunsKeyOf = (args: {
  projectId: string
  routineIds: readonly string[]
}): string => `${FACTORY_PREFIX}runs:${args.projectId}:${args.routineIds.join(',')}`

export const factoryPromptKeyOf = (routineId: string): string =>
  `${FACTORY_PREFIX}prompt:${routineId}`

export const refreshFactory = (client: QueryClient): Promise<void> =>
  client.invalidateQueries({
    predicate: ({ queryKey: [key] }) => typeof key === 'string' && key.startsWith(FACTORY_PREFIX),
  })
