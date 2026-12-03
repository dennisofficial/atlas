import { spawnElapsedOf, spawnRunning, spawnTitleOf } from '@dltech/atlas-client/transcript'
import { EAgentStatus } from '@dltech/atlas-core'
import { space } from '@dltech/atlas-ui/tokens'
import {
  ETextRole,
  ETraceStatus,
  FilesChangedSummary,
  Spinner,
  Step,
  Text,
  Trace,
  useTheme,
  withAlpha,
} from '@dltech/atlas-ui-native'
import { Bot } from 'lucide-react-native'
import { useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'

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
  const files = row.files === undefined || running ? undefined : row.files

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
        titleLines={2}
        status={running ? ETraceStatus.Running : failed ? ETraceStatus.Error : undefined}
        detail={
          <View style={styles.detail}>
            <Text
              size={ETextRole.Sm}
              color={withAlpha({ color: theme.mutedForeground, alpha: 0.7 })}
              selectable
              style={styles.elapsed}
            >
              {spawnElapsedOf({ item: row, now })}
            </Text>
            {files === undefined ? null : <FilesChangedSummary files={files} />}
          </View>
        }
        onPress={handleOpenAgent}
      />
    </Trace>
  )
}

const styles = StyleSheet.create({
  detail: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space(2),
  },
  elapsed: {
    flexShrink: 0,
    fontVariant: ['tabular-nums'],
  },
})
