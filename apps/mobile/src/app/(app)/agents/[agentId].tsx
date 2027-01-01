import { ETextRole, ETextTone, Text, useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { router, Stack, useLocalSearchParams } from 'expo-router'
import { useCallback, useMemo, useState } from 'react'
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import type { SpawnItem } from '@dltech/atlas-client/transcript'
import { transcriptInsetOf } from '../../../layout/transcript-inset'
import { useContentWidth } from '../../../layout/use-content-width'
import { useKeyboard } from '../../../layout/use-keyboard'
import { pushedHeaderOptionsOf } from '../../../navigation/header-options'
import { SessionSkeleton } from '../../../thread/components/session-skeleton'
import { AgentFailureRow } from '../../../thread/components/agent-failure-row'
import { McpIconsProvider } from '../../../thread/components/mcp-icons'
import { Transcript } from '../../../thread/components/transcript'
import type { ThreadRow } from '../../../thread/rows'
import { AgentModelDock } from '../../../thread/session/agent-model-dock'
import { useAgentScreen } from '../../../thread/session/use-agent-screen'

const NO_ROWS: readonly ThreadRow[] = []
const NO_DOCKED: readonly SpawnItem[] = []

export default function AgentScreen() {
  const theme = useTheme()
  const { agentId, sessionId, title, parentThreadId } = useLocalSearchParams<{
    agentId: string
    sessionId: string
    title?: string
    parentThreadId?: string
  }>()
  const agent = useAgentScreen({ sessionId, agentId, parentThreadId })
  const barWidth = useContentWidth()
  const [dockHeight, setDockHeight] = useState(0)
  const insets = useSafeAreaInsets()
  const keyboardInset = useKeyboard().inset
  const bottomInset = transcriptInsetOf({ dockHeight, keyboardInset, safeBottom: insets.bottom })
  const { composer, stagedRows, queued } = agent.messages
  const transcriptRows = useMemo(() => [...agent.rows, ...stagedRows], [agent.rows, stagedRows])
  const queuedTurns = useMemo(() => ({ queued }), [queued])

  const handleDockLayout = useCallback((event: LayoutChangeEvent) => {
    setDockHeight(event.nativeEvent.layout.height)
  }, [])

  const handleOpenAgent = useCallback(
    (id: string) => {
      router.push(`/agents/${id}?sessionId=${sessionId}&parentThreadId=${agentId}`)
    },
    [sessionId, agentId],
  )

  const placeholder = agent.loaded ? undefined : agent.failedToLoad ? (
    <View style={styles.center}>
      <Text size={ETextRole.Sm} tone={ETextTone.Destructive}>
        This sub-agent could not be loaded.
      </Text>
    </View>
  ) : (
    <SessionSkeleton />
  )

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <Stack.Screen
        options={pushedHeaderOptionsOf({
          title: agent.failedToLoad ? '' : (title ?? agent.title),
          barWidth,
        })}
      />
      <McpIconsProvider icons={agent.mcpIcons}>
        <Transcript
          rows={agent.loaded ? transcriptRows : NO_ROWS}
          answerIds={agent.answerIds}
          docked={agent.loaded ? agent.docked : NO_DOCKED}
          shells={agent.loaded ? agent.shells : undefined}
          working={agent.loaded && agent.turnRunning}
          placeholder={placeholder}
          now={agent.now}
          threadId={agentId}
          sessionId={sessionId}
          onLoadOlder={agent.loadOlder}
          agentLinks={agent.agentLinks}
          onOpenAgent={handleOpenAgent}
          bottomInset={bottomInset}
          queued={agent.loaded ? queuedTurns : undefined}
          resume={agent.resume}
          ending={
            agent.agentFailure === undefined ? undefined : (
              <AgentFailureRow failure={agent.agentFailure} />
            )
          }
        />
        <AgentModelDock
          ready={agent.loaded && !agent.failedToLoad && agent.writable}
          composer={composer}
          model={agent.model}
          context={agent.context}
          usage={agent.usage}
          notice={agent.notice}
          onLayout={handleDockLayout}
        />
      </McpIconsProvider>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  center: {
    alignItems: 'center',
    flex: 1,
    gap: space(2),
    justifyContent: 'center',
  },
})
