import type { BootView } from '@dltech/atlas-client/session'
import type { RailPromptMark } from '@dltech/atlas-client/stream'
import type { SpawnItem } from '@dltech/atlas-client/transcript'
import { space } from '@dltech/atlas-ui/tokens'
import { type ElementRef, type ReactElement, useCallback, useMemo, useRef } from 'react'
import { useHeaderHeight } from 'expo-router/build/react-navigation/elements/index'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { FlatList, type ListRenderItem, Platform, StyleSheet, View } from 'react-native'

import type { MessageActionHandlers } from '../message-actions'
import type { RowResume } from '../stopped-line'
import type { SessionNameOf, ThreadRow } from '../rows'
import { listBottomPaddingOf, nativeBottomInsetOf } from '../../layout/transcript-inset'
import { useKeyboard } from '../../layout/use-keyboard'
import { usesGlassHeader } from '../../navigation/glass-header'
import type { AgentLinks } from '../session/agent-links'
import type { BackgroundWait } from '../session/background-wait'
import { BootRowView } from './boot-row'
import type { QueuedTurnsProps } from './queued-turns'
import { ScrollToEndButton } from './scroll-to-end-button'
import { showWorkingOf } from './show-working'
import { transcriptFooterOf } from './transcript-footer'
import { EmptyTranscript } from './transcript-placeholders'
import { TranscriptGalleryProvider, useTranscriptGallery } from './transcript-gallery'
import { TranscriptRail } from './transcript-rail'
import { railRowMarksOf } from './transcript-rail-model'
import { TranscriptRow } from './transcript-row'
import { useFirstReveal } from './use-first-reveal'
import { useTailWindow } from './use-tail-window'
import { useTranscriptRail } from './use-transcript-rail'
import { useTranscriptTail } from './use-transcript-tail'
import { useSpawnGroups } from './use-spawn-groups'
import { useTurnFolds } from './use-turn-folds'
import { TAIL_WINDOW_ROWS } from '../tail-window'
import { EFollowScroll, followFocusYOf, followScrollOf } from '../speech/follow-scroll'
import { SpeechFollowContext, type ISpeechFollowRequest } from '../speech/speech-follow-context'

const FOLLOW_PAUSE_MS = 4_000

const keyOf = (row: ThreadRow): string => row.id

const NO_RETRY = () => undefined

export const Transcript = ({
  rows: allRows,
  docked,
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
  marks,
  onRevealMark,
  onRetryWake,
}: {
  rows: readonly ThreadRow[]
  docked: readonly SpawnItem[]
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
  marks?: readonly RailPromptMark[] | undefined
  onRevealMark?: ((mark: RailPromptMark) => Promise<void>) | undefined
  onRetryWake?: (() => void) | undefined
}) => {
  const {
    rows: foldedRows,
    handleToggleFold,
    handleOpenFold,
  } = useTurnFolds({
    rows: allRows,
    running: working,
    threadId,
  })
  const { rows: groupedRows, handleToggleGroup } = useSpawnGroups({
    rows: foldedRows,
    docked,
    threadId,
  })
  const { rows, hasEarlier, showEarlier, revealPrepended, revealRow } = useTailWindow({
    rows: groupedRows,
    threadId,
  })
  const awaitingFirstReveal = rows.length > 0
  const { revealed, reveal } = useFirstReveal({ threadId, waiting: awaitingFirstReveal })
  const listRef = useRef<FlatList<ThreadRow>>(null)
  const keyboardVisible = useKeyboard().inset > 0
  const safeArea = useSafeAreaInsets()
  const headerHeight = useHeaderHeight()
  const railTopInset = usesGlassHeader() ? headerHeight : 0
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
    firstRowId: groupedRows[0]?.id,
    onLoadOlder,
  })
  const railMarks = useMemo(() => marks ?? railRowMarksOf(groupedRows), [groupedRows, marks])
  const rail = useTranscriptRail({
    scrollRows: rows,
    allRows: groupedRows,
    marks: railMarks,
    listRef,
    topInset: railTopInset,
    bottomInset,
    detachTail: handleDetachTail,
    revealRow,
    onRevealMark,
    onScroll: handleTailScroll,
    onScrollBeginDrag: handleTailScrollBeginDrag,
    onMomentumScrollBegin: handleTailMomentumScrollBegin,
  })
  const gallery = useTranscriptGallery({
    rows: allRows,
    visibleRows: groupedRows,
    sessionId,
    threadId,
    onOpenFold: handleOpenFold,
    onCentre: rail.centreRow,
  })
  const viewportRef = useRef<ElementRef<typeof View>>(null)
  const followPausedUntil = useRef(0)
  const centreRow = rail.centreRow
  const handleFollow = useCallback(
    ({ node, messageId, focusFraction }: ISpeechFollowRequest) => {
      const viewport = viewportRef.current
      if (node === null || viewport === null) return
      if (Date.now() < followPausedUntil.current) return
      node.measureInWindow((_x, top, _width, height) => {
        viewport.measureInWindow((_vx, vTop, _vw, vHeight) => {
          const visible = {
            top: vTop + railTopInset,
            bottom: vTop + vHeight - Math.max(bottomInset, nativeBottom),
          }
          if (
            followScrollOf({ block: { top, bottom: top + height }, visible }) === EFollowScroll.None
          )
            return
          centreRow({
            rowId: messageId,
            focusY: followFocusYOf({ height, fraction: focusFraction }),
            animated: true,
          })
        })
      })
    },
    [bottomInset, centreRow, nativeBottom, railTopInset],
  )
  const handleScrollBeginDrag = useCallback(
    (event: Parameters<typeof rail.handleScrollBeginDrag>[0]) => {
      followPausedUntil.current = Date.now() + FOLLOW_PAUSE_MS
      rail.handleScrollBeginDrag(event)
    },
    [rail.handleScrollBeginDrag],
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
      <TranscriptRow
        row={item}
        threadId={threadId}
        sessionId={sessionId}
        agentLinks={agentLinks}
        sessionNameOf={sessionNameOf}
        onOpenAgent={onOpenAgent}
        messageActions={messageActions}
        resume={resume}
        workHint={workHint}
        onRetryWake={onRetryWake}
        onToggleFold={handleToggleFold}
        onToggleGroup={handleToggleGroup}
        onItemLayout={rail.handleItemLayout}
      />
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
      onRetryWake,
      handleToggleFold,
      handleToggleGroup,
      rail.handleItemLayout,
    ],
  )

  const header =
    boot === undefined || boot === null ? null : (
      <BootRowView view={boot} now={now} onRetry={onRetryBoot ?? NO_RETRY} />
    )

  const hasQueued = queued !== undefined && queued.queued.rows.length > 0
  const waiting = !working && background !== undefined && background !== null
  const footer = transcriptFooterOf({
    ending,
    working: showWorking,
    waiting,
    background,
    queued,
    threadId,
    sessionId,
    sessionNameOf,
  })

  const emptyView =
    placeholder ??
    (working || header !== null || hasQueued || waiting || ending !== undefined ? undefined : (
      <EmptyTranscript />
    ))

  return (
    <TranscriptGalleryProvider value={gallery}>
      <SpeechFollowContext.Provider value={handleFollow}>
        <View ref={viewportRef} style={styles.root}>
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
            showsVerticalScrollIndicator={!rail.visible}
            onScroll={rail.handleScroll}
            onScrollToIndexFailed={rail.handleScrollToIndexFailed}
            onScrollBeginDrag={handleScrollBeginDrag}
            onScrollEndDrag={handleScrollEndDrag}
            onMomentumScrollBegin={rail.handleMomentumScrollBegin}
            onMomentumScrollEnd={handleMomentumScrollEnd}
            scrollEventThrottle={16}
            initialNumToRender={TAIL_WINDOW_ROWS}
            maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
            onContentSizeChange={handleTailContentSizeChange}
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
          <TranscriptRail {...rail.railProps} />
        </View>
      </SpeechFollowContext.Provider>
    </TranscriptGalleryProvider>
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
