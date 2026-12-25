import { EAccessScope, type AccessScope, type ScopedMcpServerMove } from '@dltech/atlas-wire/web'

import { grantMoveBranchesOf, type GrantMoveScopeOption } from '../access/grants'
import { mcpServersInputOf, type McpScope } from './scope'

export type McpMoveTarget = { readonly name: string; readonly scope: McpScope }

export type McpMoveBranch = { readonly label: string; readonly targets: readonly McpMoveTarget[] }

const accessScopeOfMcp = (scope: McpScope): AccessScope => {
  if (scope.kind === 'project') return { kind: EAccessScope.Project, projectId: scope.id }
  if (scope.kind === 'group') return { kind: EAccessScope.Group, groupId: scope.id }
  return { kind: EAccessScope.Personal }
}

const mcpScopeOfAccess = (scope: AccessScope): McpScope => {
  if (scope.kind === EAccessScope.Project) return { kind: 'project', id: scope.projectId }
  if (scope.kind === EAccessScope.Group) return { kind: 'group', id: scope.groupId }
  return { kind: 'user' }
}

export const mcpMoveBranchesOf = (args: {
  scope: McpScope
  groups: readonly GrantMoveScopeOption[]
  projects: readonly GrantMoveScopeOption[]
}): McpMoveBranch[] =>
  grantMoveBranchesOf({ ...args, scope: accessScopeOfMcp(args.scope) }).map((branch) => ({
    label: branch.label,
    targets: branch.targets.map((target) => ({
      name: target.name,
      scope: mcpScopeOfAccess(target.scope),
    })),
  }))

export const mcpServerMoveInputOf = (args: {
  name: string
  scope: McpScope
  target: McpScope
}): ScopedMcpServerMove => ({
  ...mcpServersInputOf(args.scope),
  name: args.name,
  target: mcpServersInputOf(args.target),
})
