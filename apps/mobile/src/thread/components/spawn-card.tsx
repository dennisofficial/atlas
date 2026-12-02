import { spawnElapsedOf, spawnRunning, spawnTitleOf } from '@dltech/atlas-client/transcript'
import { EAgentStatus } from '@dltech/atlas-core'
import { space } from '@dltech/atlas-ui/tokens'
import {
  ETextRole,
  ETextTone,
  ETraceStatus,
  FilesChangedSummary,
  Markdown,
  Spinner,
  Step,
  Text,
  Trace,
  useTheme,
} from '@dltech/atlas-ui-native'
import { Bot } from 'lucide-react-native'
import { useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import type { SpawnRow } from '../rows'
import { AgentOpenLink } from './agent-open-link'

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
  const handleOpenAgent = onOpenAgent === undefined ? undefined : () => onOpenAgent(row.agentId)

  useEffect(() => {
    if (!running) return undefined
    const timer = setInterval(() => setNow(Date.now()), TICK_MS)
    return () => clearInterval(timer)
  }, [running])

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
        title={`${running ? 'Running' : 'Ran'} the ${spawnTitleOf({ item: row })} agent`}
        description={spawnElapsedOf({ item: row, now })}
        status={running ? ETraceStatus.Running : failed ? ETraceStatus.Error : undefined}
        meta={
          row.files === undefined || running ? undefined : <FilesChangedSummary files={row.files} />
        }
        defaultOpen={false}
      >
        <View style={styles.body}>
          {row.brief === undefined ? null : (
            <Text size={ETextRole.Sm} tone={ETextTone.Muted}>
              {row.brief}
            </Text>
          )}
          {row.errorText === undefined ? null : (
            <Text size={ETextRole.Sm} tone={ETextTone.Destructive}>
              {row.errorText}
            </Text>
          )}
          {row.errorText === undefined && row.result !== undefined ? (
            <Markdown value={row.result} />
          ) : null}
        </View>
      </Step>
      {handleOpenAgent === undefined ? null : <AgentOpenLink onPress={handleOpenAgent} />}
    </Trace>
  )
}

const styles = StyleSheet.create({
  body: {
    gap: space(2),
  },
})
