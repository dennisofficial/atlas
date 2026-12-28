import { ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import type { McpTaskRow } from '@dltech/atlas-session-details'
import { useMemo } from 'react'

import { DetailsSection } from '../primitives/details-section'
import { FoldedRows } from '../primitives/folded-rows'
import { useNowEvery } from '../primitives/use-now-every'
import { McpTaskDetailsRow } from './mcp-task-row'
import { mcpTaskRowViewOf } from './mcp-tasks-model'
import { useMcpTaskStops } from './use-mcp-task-stops'

const TICK_MS = 1000

export const McpTasksSection = ({
  sessionId,
  rows,
}: {
  sessionId: string
  rows: readonly McpTaskRow[]
}) => {
  const taskIds = useMemo(() => rows.map((row) => row.id), [rows])
  const now = useNowEvery({ enabled: rows.length > 0, tickMs: TICK_MS })
  const stops = useMcpTaskStops({ sessionId, taskIds })
  if (rows.length === 0) return null
  return (
    <DetailsSection
      title="MCP tasks"
      trailing={
        <Text size={ETextRole.Xs} tone={ETextTone.Muted}>
          {rows.length}
        </Text>
      }
    >
      <FoldedRows
        rows={rows}
        rowKey={(row) => row.id}
        render={(row) => {
          const view = mcpTaskRowViewOf({ row, state: stops.stateOf(row.id), now })
          return <McpTaskDetailsRow view={view} onStop={() => void stops.stop(row.id)} />
        }}
      />
    </DetailsSection>
  )
}
