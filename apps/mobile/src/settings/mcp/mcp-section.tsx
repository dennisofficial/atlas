import { EFontFamily, ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import type { McpScope } from '@dltech/atlas-client/settings'
import { EConfigLayer, type McpServerLayer } from '@dltech/atlas-wire/web'
import { router, Stack } from 'expo-router'
import { Platform } from 'react-native'

import { useAuth } from '../../auth/auth-provider'
import { EResourceState } from '../api-resource-state'
import { InheritedLayers } from '../inherited-layers'
import { ActionRow, NavRow, Section, StatusRows } from '../settings-parts'
import { NoteRow } from '../note-row'
import { mcpAddParamsOf } from './mcp-add-scope'
import { ServerRow } from './mcp-rows'
import { useMcp, useMcpLayers } from './use-mcp'

const addHrefOf = (scope: McpScope) => ({
  pathname: '/settings/mcp-add' as const,
  params: mcpAddParamsOf(scope),
})

const InheritedServers = ({
  layers,
  own,
  ownId,
}: {
  layers: readonly McpServerLayer[]
  own: EConfigLayer
  ownId: string
}) => (
  <InheritedLayers
    layers={layers}
    current={own}
    currentId={ownId}
    page="mcp"
    keyOf={(item) => item.name}
    renderRow={({ item }) => (
      <>
        <Text size={ETextRole.Sm} family={EFontFamily.Mono}>
          {item.name}
        </Text>
        {item.overriddenBy === null ? null : (
          <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
            {`Replaced by ${item.overriddenBy}`}
          </Text>
        )}
      </>
    )}
  />
)

export const McpSection = ({ scope }: { scope: McpScope }) => {
  const { api } = useAuth()
  const mcp = useMcp({ api, scope })
  const own = scope.kind === 'group' ? EConfigLayer.Group : EConfigLayer.Project
  const { layers } = useMcpLayers({ api, scope })
  const handleAdd = () => router.push(addHrefOf(scope))

  return (
    <>
      <Stack.Screen
        options={{
          unstable_headerRightItems:
            Platform.OS === 'ios'
              ? () => [
                  {
                    type: 'button' as const,
                    label: 'Add server',
                    icon: { type: 'sfSymbol' as const, name: 'plus' },
                    accessibilityLabel: 'Add MCP server',
                    onPress: handleAdd,
                  },
                ]
              : undefined,
        }}
      />
      {mcp.notice === undefined ? null : (
        <Text size={ETextRole.Sm} tone={mcp.notice.ok ? ETextTone.Muted : ETextTone.Destructive}>
          {mcp.notice.message}
        </Text>
      )}
      {mcp.state === EResourceState.Loading ? <StatusRows state={EResourceState.Loading} /> : null}
      {mcp.state === EResourceState.Failed ? (
        <StatusRows
          state={EResourceState.Failed}
          onRetry={mcp.reload}
          failure="MCP servers could not be loaded."
        />
      ) : null}
      {mcp.state !== EResourceState.Ready ? null : (
        <Section title="Servers">
          {mcp.rows.length === 0 ? (
            <NoteRow text="No MCP servers yet. Add one to give threads extra tools." />
          ) : (
            mcp.rows.map((row) => <ServerRow key={row.id} mcp={mcp} row={row} />)
          )}
          <ActionRow label="Add MCP server" onPress={handleAdd} />
        </Section>
      )}
      {scope.kind === 'user' ? null : (
        <Section>
          <NavRow
            label="Personal MCP settings"
            onPress={() => router.push('/settings/integrations')}
          />
        </Section>
      )}
      {scope.kind === 'user' ? null : (
        <InheritedServers layers={layers} own={own} ownId={scope.id} />
      )}
    </>
  )
}
