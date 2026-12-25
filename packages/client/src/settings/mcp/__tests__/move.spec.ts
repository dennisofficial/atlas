import { describe, expect, it } from 'bun:test'

import { EMcpServerScope } from '@dltech/atlas-wire/web'

import { mcpMoveBranchesOf, mcpServerMoveInputOf } from '../move'

const groups = [{ id: 'grp_1', name: 'Comp AI' }]
const projects = [
  { id: 'proj_1', name: 'atlas' },
  { id: 'proj_2', name: 'comp' },
]

describe('mcpMoveBranchesOf', () => {
  it('offers every scope but the one the server is in', () => {
    expect(
      mcpMoveBranchesOf({ scope: { kind: 'project', id: 'proj_1' }, groups, projects }),
    ).toEqual([
      { label: 'Personal', targets: [{ name: 'Personal', scope: { kind: 'user' } }] },
      { label: 'Group', targets: [{ name: 'Comp AI', scope: { kind: 'group', id: 'grp_1' } }] },
      { label: 'Project', targets: [{ name: 'comp', scope: { kind: 'project', id: 'proj_2' } }] },
    ])
    expect(
      mcpMoveBranchesOf({ scope: { kind: 'user' }, groups, projects }).map(({ label }) => label),
    ).toEqual(['Group', 'Project'])
    expect(
      mcpMoveBranchesOf({ scope: { kind: 'group', id: 'grp_1' }, groups, projects }).map(
        ({ label }) => label,
      ),
    ).toEqual(['Personal', 'Project'])
  })
})

describe('mcpServerMoveInputOf', () => {
  it('names the scope the server leaves and the one it goes to', () => {
    expect(
      mcpServerMoveInputOf({
        name: 'docs',
        scope: { kind: 'project', id: 'proj_1' },
        target: { kind: 'user' },
      }),
    ).toEqual({
      name: 'docs',
      scope: EMcpServerScope.Project,
      projectId: 'proj_1',
      target: { scope: EMcpServerScope.Personal },
    })
  })
})
