import {
  Button,
  EButtonSize,
  EButtonVariant,
  ETextRole,
  ETextTone,
  Text,
  useTheme,
  Spinner,
} from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router'
import { useHeaderHeight } from 'expo-router/build/react-navigation/elements/index'
import { useCallback, useMemo, useState } from 'react'
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native'
import { useDetailsCard } from '../../../../details/use-details-card'
import { requestPodWake } from '../../../../details/sections/request-pod-wake'
import { SessionDetailsLayer } from '../../../../details/session-details-layer'
import { useAuth } from '../../../../auth/auth-provider'
import { KeyboardDock } from '../../../../layout/keyboard-dock'
import { transcriptInsetOf } from '../../../../layout/transcript-inset'
import { useKeyboard } from '../../../../layout/use-keyboard'
import { GlassSurface } from '../../../../navigation/glass-surface'
import { usesGlassHeader } from '../../../../navigation/glass-header'
import { CommandListSheet } from '../../../../thread/composer/command-list-sheet'
import { Composer } from '../../../../thread/composer/composer'
import { ContextRing } from '../../../../thread/composer/context-ring'
import { StaleCard } from '../../../../thread/composer/stale-card'
import { BlockingStatus } from '../../../../thread/components/blocking-status'
import { useAttachments } from '../../../../thread/composer/use-attachments'
import { usePlanUsage } from '../../../../thread/composer/use-plan-usage'
import { OperatorRequestDock } from '../../../../thread/components/operator-request-card'
import { RunFailureCard } from '../../../../thread/components/run-failure-card'
import { StartFailedCard } from '../../../../thread/components/start-failed-card'
import { SessionSkeleton } from '../../../../thread/components/session-skeleton'
import { McpIconsProvider } from '../../../../thread/components/mcp-icons'
import { Transcript } from '../../../../thread/components/transcript'
import { selectedSessionStore } from '../../../../sessions/selected-session'
import { ArchivedBanner } from '../../../../thread/session/archived-banner'
import { UnresolvedSessionBanner } from '../../../../thread/session/unresolved-session-banner'
import { ESummaryState } from '../../../../thread/session/use-resolved-session-summary'
import { SessionModelControls } from '../../../../thread/session/session-model-controls'
import { useSessionHeaderOptions } from '../../../../thread/session/use-session-header-options'
import { useSessionScreen } from '../../../../thread/session/use-session-screen'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { SpeechPillDock } from '../../../../thread/speech/speech-pill-dock'
import { SpeechProvider } from '../../../../thread/speech/speech-provider'
import type { SpawnItem } from '@dltech/atlas-client/transcript'
import type { ThreadRow } from '../../../../thread/rows'

const NO_ROWS: readonly ThreadRow[] = []
const NO_DOCKED: readonly SpawnItem[] = []

export default function SessionScreen() {
  const theme = useTheme()
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>()
  const session = useSessionScreen({ sessionId: id, fallbackTitle: title })
  const attachments = useAttachments()
  const { api } = useAuth()
  const model = session.commands.model
  const usage = usePlanUsage({ api, modelRef: model.pinnedRef, working: session.working })
  const details = useDetailsCard(id)
  const [dockHeight, setDockHeight] = useState(0)
  const [restoredId, setRestoredId] = useState<string | null>(null)
  const handleRestored = useCallback(() => setRestoredId(id), [id])
  const restored = restoredId === id
  const known = session.summaryState === ESummaryState.Known
  const knownActive = known && (!session.header.archived || restored)
  const showArchivedBanner = known && (session.header.archived || restored)
  const headerOptions = useSessionHeaderOptions({
    header: session.header,
    details: knownActive ? details : undefined,
  })
  const insets = useSafeAreaInsets()
  const headerHeight = useHeaderHeight()
  const archivedBannerTop = usesGlassHeader() ? headerHeight : 0
  const keyboardInset = useKeyboard().inset
  const bottomInset = transcriptInsetOf({
    dockHeight,
    keyboardInset,
    safeBottom: insets.bottom,
  })
  const transcriptRows = useMemo(
    () => [...session.rows, ...session.stagedRows],
    [session.rows, session.stagedRows],
  )

  const queuedTurns = useMemo(
    () => ({
      queued: session.queued,
      onEdit: session.withdrawEdit,
      onRemove: session.withdrawRemove,
    }),
    [session.queued, session.withdrawEdit, session.withdrawRemove],
  )

  useFocusEffect(
    useCallback(() => {
      selectedSessionStore().select(id)
    }, [id]),
  )

  const handleDockLayout = useCallback((event: LayoutChangeEvent) => {
    setDockHeight(event.nativeEvent.layout.height)
  }, [])

  const handleOpenAgent = useCallback(
    (agentId: string) => {
      router.push(`/agents/${agentId}?sessionId=${id}`)
    },
    [id],
  )

  const retryWake = useCallback(() => {
    void requestPodWake({ api, sessionId: id }).catch(() => undefined)
  }, [api, id])

  const placeholder = session.loaded ? undefined : session.failedToLoad ? (
    <View style={styles.center}>
      <Text size={ETextRole.Sm} tone={ETextTone.Destructive}>
        This session could not be loaded.
      </Text>
    </View>
  ) : (
    <SessionSkeleton />
  )

  return (
    <SpeechProvider>
      <View style={[styles.screen, { backgroundColor: theme.background }]}>
        <Stack.Screen options={headerOptions} />
        <View style={styles.content}>
          {known && showArchivedBanner ? (
            <ArchivedBanner
              sessionId={id}
              top={archivedBannerTop}
              sandboxRemoved={session.header.sandboxRemoved}
              onRestored={handleRestored}
            />
          ) : null}
          {known ? null : (
            <UnresolvedSessionBanner
              state={session.summaryState}
              top={archivedBannerTop}
              onRetry={session.retrySummary}
            />
          )}
          <McpIconsProvider icons={session.mcpIcons}>
            <Transcript
              rows={session.loaded ? transcriptRows : NO_ROWS}
              docked={session.loaded ? session.docked : NO_DOCKED}
              shells={session.loaded ? session.shells : undefined}
              working={session.loaded && session.turnRunning}
              waking={session.loaded && session.waking}
              placeholder={placeholder}
              now={session.now}
              boot={session.loaded ? session.boot : null}
              onRetryBoot={() => void session.retry()}
              threadId={id}
              sessionId={id}
              onLoadOlder={session.loadOlder}
              agentLinks={session.agentLinks}
              sessionNameOf={session.sessionNameOf}
              onOpenAgent={handleOpenAgent}
              bottomInset={bottomInset}
              queued={session.loaded && knownActive ? queuedTurns : undefined}
              messageActions={knownActive ? session.messageActions : undefined}
              resume={knownActive ? session.resume : undefined}
              workHint={session.workHint}
              marks={session.rail.marks}
              onRevealMark={session.rail.revealMark}
              onRetryWake={knownActive ? retryWake : undefined}
            />
          </McpIconsProvider>
          {session.loaded && knownActive ? (
            <KeyboardDock overlay>
              <View onLayout={handleDockLayout}>
                {session.startFailure !== undefined ? null : session.runFailure !== null ? (
                  <RunFailureCard card={session.runFailure} />
                ) : session.failure === null ? null : (
                  <View style={styles.operator}>
                    <GlassSurface style={styles.failure}>
                      <Text
                        size={ETextRole.Xs}
                        tone={ETextTone.Destructive}
                        style={styles.failureText}
                      >
                        {session.failure}
                      </Text>
                      <Button
                        label="Retry"
                        size={EButtonSize.Sm}
                        variant={EButtonVariant.Outline}
                        onPress={() => void session.retry()}
                      />
                    </GlassSurface>
                  </View>
                )}
                <OperatorRequestDock operator={session.operator} />
                {session.stale ? (
                  <View style={styles.operator}>
                    <StaleCard />
                  </View>
                ) : null}
                {session.stateLine === null ? null : (
                  <View style={styles.stateRow}>
                    {session.catchingUp ? <Spinner color={theme.mutedForeground} /> : null}
                    <Text size={ETextRole.Xs} tone={ETextTone.Muted} style={styles.state}>
                      {session.stateLine}
                    </Text>
                    {session.canReconnect ? (
                      <Button
                        label="Reconnect"
                        size={EButtonSize.Sm}
                        variant={EButtonVariant.Ghost}
                        onPress={session.reconnect}
                      />
                    ) : null}
                  </View>
                )}
                {session.startFailure === undefined ? null : (
                  <StartFailedCard
                    key={session.startFailure.since ?? session.startFailure.reason}
                    reason={session.startFailure.reason}
                    onRetry={session.retry}
                  />
                )}
                <SpeechPillDock />
                <Composer
                  working={session.working}
                  attachments={attachments}
                  onSend={session.send}
                  onStop={session.stop}
                  restored={session.restored}
                  draftSessionId={id}
                  refusal={session.notice}
                  entries={session.commands.entries}
                  clientActions={session.commands.clientActions}
                  status={<BlockingStatus command={session.blocking} now={session.now} />}
                  trailing={<ContextRing context={session.context} usage={usage} />}
                >
                  <SessionModelControls model={model} />
                </Composer>
              </View>
              <CommandListSheet
                open={session.commands.commandList.open}
                onClose={session.commands.commandList.onClose}
                entries={session.commands.entries}
              />
            </KeyboardDock>
          ) : null}
          {knownActive ? (
            <SessionDetailsLayer
              open={details.open}
              onClose={details.close}
              bottomInset={bottomInset}
              sessionId={id}
              view={session.view}
              status={session.status}
              feed={session.feed}
            />
          ) : null}
        </View>
      </View>
    </SpeechProvider>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    flex: 1,
  },
  center: {
    alignItems: 'center',
    flex: 1,
    gap: space(2),
    justifyContent: 'center',
  },
  failure: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(2),
    padding: space(2.5),
  },
  failureText: {
    flex: 1,
  },
  operator: {
    paddingBottom: space(2),
    paddingHorizontal: space(3),
  },
  stateRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: space(1.5),
    paddingBottom: space(1),
    paddingHorizontal: space(4),
  },
  state: {
    flexShrink: 1,
  },
})
