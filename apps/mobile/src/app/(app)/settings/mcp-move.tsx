import {
  mcpMoveBranchesOf,
  mcpServerMoveInputOf,
  type McpMoveTarget,
} from '@dltech/atlas-client/settings'
import { mcpServerTitleOf } from '@dltech/atlas-core'
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'

import { useAuth } from '../../../auth/auth-provider'
import { FormMessage } from '../../../settings/form-message'
import { mcpScopeOfParams, type McpMoveParams } from '../../../settings/mcp/mcp-add-scope'
import { NoteRow } from '../../../settings/note-row'
import { ActionRow, Section, StatusRows } from '../../../settings/settings-parts'
import { SettingsScroll } from '../../../settings/settings-scroll'
import { useApiResource } from '../../../settings/use-api-resource'

const targetKeyOf = ({ scope }: McpMoveTarget): string =>
  scope.kind === 'user' ? scope.kind : `${scope.kind}:${scope.id}`

export default function MoveMcpServerScreen() {
  const { api } = useAuth()
  const params = useLocalSearchParams<McpMoveParams>()
  const scope = mcpScopeOfParams(params)
  const name = params.name ?? ''
  const title = mcpServerTitleOf(name)
  const [movingTo, setMovingTo] = useState<string>()
  const [failure, setFailure] = useState<string>()
  const branches = useApiResource({
    load: async () => {
      if (api === undefined) throw new Error('Not signed in')
      const [groups, projects] = await Promise.all([
        api.projectGroups.list.query(),
        api.projects.list.query(),
      ])
      return mcpMoveBranchesOf({ scope, groups: groups.groups, projects })
    },
    deps: [api, params.scope, params.id],
  })

  const handleMove = (target: McpMoveTarget) => {
    if (api === undefined || movingTo !== undefined) return
    setMovingTo(targetKeyOf(target))
    setFailure(undefined)
    api.mcpServers.move
      .mutate(mcpServerMoveInputOf({ name, scope, target: target.scope }))
      .then(() => router.back())
      .catch((error: unknown) =>
        setFailure(error instanceof Error ? error.message : `${title} could not be moved.`),
      )
      .finally(() => setMovingTo(undefined))
  }

  return (
    <SettingsScroll>
      {failure === undefined ? null : <FormMessage error text={failure} />}
      <StatusRows
        state={branches.state}
        onRetry={branches.reload}
        failure="Move destinations could not be loaded."
      />
      {branches.data?.length === 0 ? (
        <Section>
          <NoteRow text="There is nowhere to move this server yet. Create a project or a group first." />
        </Section>
      ) : null}
      {branches.data?.map((branch) => (
        <Section key={branch.label} title={branch.label}>
          {branch.targets.map((target) => (
            <ActionRow
              key={targetKeyOf(target)}
              label={target.name}
              loading={movingTo === targetKeyOf(target)}
              onPress={() => handleMove(target)}
            />
          ))}
        </Section>
      ))}
    </SettingsScroll>
  )
}
