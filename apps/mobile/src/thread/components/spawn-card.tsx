import { spawnElapsedOf, spawnRunning, spawnTitleOf } from '@dltech/atlas-client/transcript'
import { EAgentStatus } from '@dltech/atlas-core'
import {
  ETraceStatus,
  FilesChangedSummary,
  Spinner,
  Step,
  Trace,
  useTheme,
} from '@dltech/atlas-ui-native'
import { Bot } from 'lucide-react-native'
import { useEffect, useState } from 'react'

import type { SpawnRow } from '../rows'
import { agentOpenerOf } from '../spawn-rows'

const TICK_MS = 1_000

export const SpawnCardView = ({
  row,
  onOpenAgent,
}: {
  row: SpawnRow
  onOpenAgent?: ((agentId: string) => void) | undefined
}) => {
  const theme = useTheme()
  const [now, setNow] = useState(() => Date.now())
  const running = spawnRunning(row)
  const failed = row.status === EAgentStatus.Failed
  const handleOpenAgent = agentOpenerOf({ row, onOpenAgent })

  useEffect(() => {
    if (!running) return undefined
    const timer = setInterval(() => setNow(Date.now()), TICK_MS)
    return () => clearInterval(timer)
  }, [running])

  const state = running ? 'Running' : failed ? 'Failed' : 'Ran'

  return (
    <Trace>
      <Step
        icon={
          running ? (
            <Spinner color={theme.mutedForeground} />
          ) : (
            <Bot size={16} color={failed ? theme.destructive : theme.mutedForeground} />
          )
        }
        title={`${state} the ${spawnTitleOf({ item: row })} agent`}
        description={spawnElapsedOf({ item: row, now })}
        status={running ? ETraceStatus.Running : failed ? ETraceStatus.Error : undefined}
        meta={
          row.files === undefined || running ? undefined : <FilesChangedSummary files={row.files} />
        }
        onPress={handleOpenAgent}
      />
    </Trace>
  )
}
