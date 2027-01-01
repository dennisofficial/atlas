import {
  decodeSettingValue,
  EMergePolicy,
  FACTORY_MERGE_POLICY_SETTING,
  type RepositoryPolicy,
} from '@dltech/atlas-core'

import { FactoryNotFoundError, FactoryRefusedError } from './errors'
import type { FactoryProjectRow } from './factory-port'
import type { ControlTx } from './port'

export type FactoryScope = { userId: string; projectId: string }

const ownedOf = (args: {
  project: FactoryProjectRow | undefined
  userId: string
}): FactoryProjectRow => {
  if (args.project === undefined || args.project.ownerUserId !== args.userId) {
    throw new FactoryNotFoundError()
  }
  return args.project
}

export const readOwnedFactoryProjectIn = async (args: {
  tx: ControlTx
  scope: FactoryScope
}): Promise<FactoryProjectRow> =>
  ownedOf({
    project: await args.tx.readFactoryProject(args.scope.projectId),
    userId: args.scope.userId,
  })

export const lockOwnedFactoryProjectIn = async (args: {
  tx: ControlTx
  scope: FactoryScope
}): Promise<FactoryProjectRow> =>
  ownedOf({
    project: await args.tx.lockFactoryProject(args.scope.projectId),
    userId: args.scope.userId,
  })

export const personalMergePolicyIn = async (args: {
  tx: ControlTx
  userId: string
}): Promise<EMergePolicy> => {
  const stored = await args.tx.readUserSetting({
    userId: args.userId,
    key: FACTORY_MERGE_POLICY_SETTING,
  })
  const value = stored === undefined ? undefined : decodeSettingValue(stored)
  return value === EMergePolicy.WhenGreen ? EMergePolicy.WhenGreen : EMergePolicy.Manual
}

export const startingPoliciesOf = (args: {
  repos: readonly string[]
  policy: EMergePolicy
}): Record<string, EMergePolicy> =>
  Object.fromEntries(args.repos.map((repo) => [repo, args.policy]))

export const changedPoliciesOf = (args: {
  policies: Record<string, EMergePolicy>
  repos: readonly string[]
  changes: readonly RepositoryPolicy[]
}): Record<string, EMergePolicy> => {
  const unknown = args.changes.find((change) => !args.repos.includes(change.repo))
  if (unknown !== undefined) {
    throw new FactoryRefusedError(`${unknown.repo} is not a repository of this project`)
  }
  return {
    ...args.policies,
    ...Object.fromEntries(args.changes.map((change) => [change.repo, change.policy])),
  }
}
