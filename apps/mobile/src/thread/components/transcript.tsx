import type { BootView } from '@dltech/atlas-client/session'
import { space } from '@dltech/atlas-ui/tokens'
import { type ReactElement, useCallback, useMemo, useRef, useState } from 'react'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import {
  FlatList,
  Platform,
  type LayoutChangeEvent,
  type ListRenderItem,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  StyleSheet,
  View,
} from 'react-native'

import type { MessageActionHandlers } from '../message-actions'
import type { RowResume } from '../stopped-line'
import type { SessionNameOf, ThreadRow } from '../rows'
import { listBottomPaddingOf, nativeBottomInsetOf } from '../../layout/transcript-inset'
import { useKeyboard } from '../../layout/use-keyboard'
import type { AgentLinks } from '../session/agent-links'
import type { BackgroundWait } from '../session/background-wait'
import { BackgroundWaitRow } from './background-wait-row'
import { BootRowView } from './boot-row'
import { QueuedTurns, type QueuedTurnsProps } from './queued-turns'
import { ScrollToEndButton } from './scroll-to-end-button'
import { showWorkingOf } from './show-working'
import { EmptyTranscript, WorkingFooter } from './transcript-placeholders'
import { TranscriptRail, type TranscriptRailHandle } from './transcript-rail'
import { ThreadRowView } from './thread-row'
import { useFirstReveal } from './use-first-reveal'
import { useTailWindow } from './use-tail-window'
import { useTranscriptTail } from './use-transcript-tail'
import { useTurnFolds } from './use-turn-folds'
import { TAIL_WINDOW_ROWS } from '../tail-window'

const keyOf = (row: ThreadRow): string => row.id

const NO_RETRY = () => undefined

export const Transcript = ({
  rows: allRows,
  working,
  waking = false,
  placeholder,
  now,
  boot,
  onRetryBoot,
  threadId,
  sessionId,
  onLoadOlder,
  agentLinks,
  sessionNameOf,
  onOpenAgent,
  bottomInset = 0,
  queued,
  background,
  messageActions,
  resume,
  workHint,
  ending,
}: {
  rows: readonly ThreadRow[]
  working: boolean
  waking?: boolean
  placeholder?: ReactElement | undefined
  now: number
  boot?: BootView | null
  onRetryBoot?: () => void
  threadId: string | undefined
  sessionId?: string | undefined
  onLoadOlder?: (() => Promise<number>) | undefined
  agentLinks?: AgentLinks | undefined
  sessionNameOf?: SessionNameOf | undefined
  onOpenAgent?: ((agentId: string) => void) | undefined
  bottomInset?: number
  queued?: QueuedTurnsProps | undefined
  background?: BackgroundWait | null | undefined
  messageActions?: MessageActionHandlers | undefined
  resume?: RowResume | undefined
  workHint?: string | undefined
  ending?: ReactElement | undefined
}) => {
  const { rows: foldedRows, handleToggleFold } = useTurnFolds({
    rows: allRows,
    running: working,
    threadId,
  })
  const { rows, hasEarlier, showEarlier, revealPrepended } = useTailWindow({
    rows: foldedRows,
    threadId,
  })
  const awaitingFirstReveal = rows.length > 0
  const { revealed, reveal } = useFirstReveal({ threadId, waiting: awaitingFirstReveal })
  const listRef = useRef<FlatList<ThreadRow>>(null)
  const keyboardVisible = useKeyboard().inset > 0
  const safeArea = useSafeAreaInsets()
  const nativeBottom = nativeBottomInsetOf({ platform: Platform.OS, safeBottom: safeArea.bottom })
  const {
    scrollToEndVisible,
    handleScroll: handleTailScroll,
    handleScrollBeginDrag: handleTailScrollBeginDrag,
    handleScrollEndDrag,
    handleMomentumScrollBegin: handleTailMomentumScrollBegin,
    handleMomentumScrollEnd,
    handleContentSizeChange: handleTailContentSizeChange,
    handleLayout,
    handleJumpToTail,
    handleDetachTail,
  } = useTranscriptTail({
    listRef,
    threadId,
    nativeBottom,
    keyboardVisible,
    awaitingFirstReveal,
    hasEarlier,
    showEarlier,
    reveal,
    revealPrepended,
    firstRowId: foldedRows[0]?.id,
    onLoadOlder,
  })
  const railRef = useRef<TranscriptRailHandle | null>(null)
  const [railVisible, setRailVisible] = useState(false)
  const handleItemLayout = useCallback((args: { id: string; event: LayoutChangeEvent }) => {
    railRef.current?.measureRow({ id: args.id, height: args.event.nativeEvent.layout.height })
  }, [])
  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      handleTailScroll(event)
      railRef.current?.handleScroll(event)
    },
    [handleTailScroll],
  )
  const handleScrollBeginDrag = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      handleTailScrollBeginDrag(event)
      railRef.current?.handleScrollStart()
    },
    [handleTailScrollBeginDrag],
  )
  const handleMomentumScrollBegin = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      handleTailMomentumScrollBegin(event)
      railRef.current?.handleScrollStart()
    },
    [handleTailMomentumScrollBegin],
  )
  const handleContentSizeChange = useCallback(
    (width: number, height: number) => {
      handleTailContentSizeChange(width, height)
      railRef.current?.setContentHeight(height)
    },
    [handleTailContentSizeChange],
  )
  const handleRailJump = useCallback(
    (args: { key: string }) => {
      const index = rows.findIndex((row) => row.id === args.key)
      if (index < 0) return
      handleDetachTail()
      listRef.current?.scrollToIndex({ index, viewPosition: 0, animated: true })
    },
    [handleDetachTail, rows],
  )
  const insets = useMemo(() => {
    const padding = listBottomPaddingOf({ clearance: bottomInset, nativeBottom })
    return {
      content: [styles.content, { paddingBottom: space(2) + padding }],
      indicator: { bottom: padding },
    }
  }, [bottomInset, nativeBottom])
  const showWorking = showWorkingOf({ rows, working, waking })
  const renderRow = useCallback<ListRenderItem<ThreadRow>>(
    ({ item }) => (
      <View style={styles.item} onLayout={(event) => handleItemLayout({ id: item.id, event })}>
        <ThreadRowView
          row={item}
          threadId={threadId}
          sessionId={sessionId}
          agentLinks={agentLinks}
          sessionNameOf={sessionNameOf}
          onOpenAgent={onOpenAgent}
          messageActions={messageActions}
          resume={resume}
          workHint={workHint}
          onToggleFold={handleToggleFold}
        />
      </View>
    ),
    [
      threadId,
      sessionId,
      agentLinks,
      sessionNameOf,
      onOpenAgent,
      messageActions,
      resume,
      workHint,
      handleToggleFold,
      handleItemLayout,
    ],
  )

  const header =
    boot === undefined || boot === null ? null : (
      <BootRowView view={boot} now={now} onRetry={onRetryBoot ?? NO_RETRY} />
    )

  const hasQueued = queued !== undefined && queued.queued.rows.length > 0
  const waiting = !working && background !== undefined && background !== null
  const footer =
    !showWorking && !hasQueued && !waiting && ending === undefined ? undefined : (
      <>
        {ending}
        {showWorking ? <WorkingFooter /> : null}
        {waiting ? (
          <View style={styles.item}>
            <BackgroundWaitRow wait={background} />
          </View>
        ) : null}
        {queued === undefined ? null : (
          <QueuedTurns
            {...queued}
            threadId={threadId}
            sessionId={sessionId}
            sessionNameOf={sessionNameOf}
          />
        )}
      </>
    )

  const emptyView =
    placeholder ??
    (working || header !== null || hasQueued || waiting || ending !== undefined ? undefined : (
      <EmptyTranscript />
    ))

  return (
    <View style={styles.root}>
      <FlatList
        ref={listRef}
        data={rows}
        keyExtractor={keyOf}
        // iOS 27 scrolls this list to the top on any tap on the native bar, header buttons included.
        // ScrollToTopGuard and a UIControl overlay both failed on the iPhone Duo; only this holds.
        // Do not remove. https://github.com/react/react-native/issues/56061
        scrollsToTop={false}
        renderItem={renderRow}
        contentInsetAdjustmentBehavior="automatic"
        scrollToOverflowEnabled
        style={awaitingFirstReveal && !revealed ? styles.unrevealed : undefined}
        contentContainerStyle={insets.content}
        scrollIndicatorInsets={insets.indicator}
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={!railVisible}
        onScroll={handleScroll}
        onScrollBeginDrag={handleScrollBeginDrag}
        onScrollEndDrag={handleScrollEndDrag}
        onMomentumScrollBegin={handleMomentumScrollBegin}
        onMomentumScrollEnd={handleMomentumScrollEnd}
        scrollEventThrottle={16}
        initialNumToRender={TAIL_WINDOW_ROWS}
        maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
        onContentSizeChange={handleContentSizeChange}
        onLayout={handleLayout}
        ListHeaderComponent={header ?? undefined}
        ListEmptyComponent={emptyView}
        ListFooterComponent={footer}
      />
      <ScrollToEndButton
        bottom={Math.max(bottomInset, nativeBottom) + space(4)}
        onPress={handleJumpToTail}
        visible={scrollToEndVisible}
      />
      <TranscriptRail
        rows={rows}
        handle={railRef}
        onJump={handleRailJump}
        onVisibleChange={setRailVisible}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  unrevealed: {
    opacity: 0,
  },
  content: {
    paddingHorizontal: space(4),
    paddingTop: space(1),
  },
  item: {
    paddingVertical: space(1.5),
  },
})
