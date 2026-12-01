import type { BootView } from '@dltech/atlas-client/session'
import { space } from '@dltech/atlas-ui/tokens'
import { type ReactElement, useCallback, useEffect, useMemo, useRef } from 'react'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import {
  FlatList,
  Platform,
  type ListRenderItem,
  type NativeScrollEvent,
  type LayoutChangeEvent,
  type NativeSyntheticEvent,
  StyleSheet,
  View,
} from 'react-native'

import type { MessageActionHandlers } from '../message-actions'
import type { RowResume } from '../stopped-line'
import { EMessageAuthor, ERowKind, type SessionNameOf, type ThreadRow } from '../rows'
import { listBottomPaddingOf, nativeBottomInsetOf } from '../../layout/transcript-inset'
import { useKeyboard } from '../../layout/use-keyboard'
import {
  EScrollSignal,
  fillsViewport,
  FOLLOWING_TAIL,
  hasMeasuredLayout,
  pinOffsetOf,
  tailFollowAfter,
  type TTailFollow,
  type TTailPin,
} from '../tail-follow'
import type { AgentLinks } from '../session/agent-links'
import type { BackgroundWait } from '../session/background-wait'
import { BackgroundWaitRow } from './background-wait-row'
import { BootRowView } from './boot-row'
import { useLoadOlder } from './use-load-older'
import { QueuedTurns, type QueuedTurnsProps } from './queued-turns'
import { EmptyTranscript, WorkingFooter } from './transcript-placeholders'
import { ThreadRowView } from './thread-row'
import { useFirstReveal } from './use-first-reveal'
import { useTailWindow } from './use-tail-window'
import { useTurnFolds } from './use-turn-folds'
import type { SignInAgainHandler } from './sign-in-row'
import { TAIL_WINDOW_ROWS } from '../tail-window'

const NEAR_TOP_PX = 400

const keyOf = (row: ThreadRow): string => row.id

const UNMEASURED: TTailPin = { offset: 0, contentHeight: 0, viewportHeight: 0 }

const NO_RETRY = () => undefined

const isStreamingMessage = (row: ThreadRow | undefined): boolean =>
  row?.kind === ERowKind.Message && row.author === EMessageAuthor.Atlas && row.streaming

const hasRunningWork = (rows: readonly ThreadRow[]): boolean =>
  rows.some((row) => row.kind === ERowKind.Work && row.running)

export const Transcript = ({
  rows: allRows,
  working,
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
  onSignInAgain,
  workHint,
}: {
  rows: readonly ThreadRow[]
  working: boolean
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
  onSignInAgain?: SignInAgainHandler | undefined
  workHint?: string | undefined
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
  const tail = useRef<TTailFollow>(FOLLOWING_TAIL)
  const measured = useRef<TTailPin>(UNMEASURED)
  const keyboardVisible = useKeyboard().inset > 0
  const safeArea = useSafeAreaInsets()
  const nativeBottom = nativeBottomInsetOf({ platform: Platform.OS, safeBottom: safeArea.bottom })
  const insets = useMemo(() => {
    const padding = listBottomPaddingOf({ clearance: bottomInset, nativeBottom })
    return {
      content: [styles.content, { paddingBottom: space(2) + padding }],
      indicator: { bottom: padding },
    }
  }, [bottomInset, nativeBottom])
  const showWorking = working && !isStreamingMessage(rows.at(-1)) && !hasRunningWork(rows)
  const renderRow = useCallback<ListRenderItem<ThreadRow>>(
    ({ item }) => (
      <View style={styles.item}>
        <ThreadRowView
          row={item}
          threadId={threadId}
          sessionId={sessionId}
          agentLinks={agentLinks}
          sessionNameOf={sessionNameOf}
          onOpenAgent={onOpenAgent}
          messageActions={messageActions}
          resume={resume}
          onSignInAgain={onSignInAgain}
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
      onSignInAgain,
      workHint,
      handleToggleFold,
    ],
  )

  const pinToTail = () => {
    if (!tail.current.following) return
    const offset = pinOffsetOf({ ...measured.current, nativeBottom })
    if (offset === undefined) return
    measured.current = { ...measured.current, offset }
    listRef.current?.scrollToOffset({ offset, animated: false })
  }

  const settleAtTail = () => {
    pinToTail()
    if (!awaitingFirstReveal || !hasMeasuredLayout(measured.current)) return
    if (hasEarlier && !fillsViewport(measured.current)) {
      showEarlier()
      return
    }
    reveal()
  }

  useEffect(() => {
    tail.current = FOLLOWING_TAIL
  }, [threadId])

  useEffect(() => {
    if (keyboardVisible) pinToTail()
  }, [keyboardVisible])

  const signalOf = (signal: EScrollSignal) => (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    tail.current = tailFollowAfter({ state: tail.current, signal, metrics: event.nativeEvent })
  }

  const isNearTop = () => !tail.current.following && measured.current.offset <= NEAR_TOP_PX

  const loadOlder = useLoadOlder({
    onLoadOlder,
    firstRowId: foldedRows[0]?.id,
    isNearTop,
    reveal: revealPrepended,
  })

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    measured.current = { ...measured.current, offset: event.nativeEvent.contentOffset.y }
    if (tail.current.following) return
    if (event.nativeEvent.contentOffset.y > NEAR_TOP_PX) return
    if (hasEarlier) {
      showEarlier()
      return
    }
    loadOlder()
  }

  const handleContentSizeChange = (_width: number, contentHeight: number) => {
    measured.current = { ...measured.current, contentHeight }
    settleAtTail()
  }

  const handleLayout = (event: LayoutChangeEvent) => {
    measured.current = { ...measured.current, viewportHeight: event.nativeEvent.layout.height }
    settleAtTail()
  }

  const header =
    boot === undefined || boot === null ? null : (
      <BootRowView view={boot} now={now} onRetry={onRetryBoot ?? NO_RETRY} />
    )

  const hasQueued = queued !== undefined && queued.queued.rows.length > 0
  const waiting = !working && background !== undefined && background !== null
  const footer =
    !showWorking && !hasQueued && !waiting ? undefined : (
      <>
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
    (working || header !== null || hasQueued || waiting ? undefined : <EmptyTranscript />)

  return (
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
      onScroll={handleScroll}
      onScrollBeginDrag={signalOf(EScrollSignal.BeginDrag)}
      onScrollEndDrag={signalOf(EScrollSignal.EndDrag)}
      onMomentumScrollBegin={signalOf(EScrollSignal.BeginMomentum)}
      onMomentumScrollEnd={signalOf(EScrollSignal.EndMomentum)}
      scrollEventThrottle={16}
      initialNumToRender={TAIL_WINDOW_ROWS}
      maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
      onContentSizeChange={handleContentSizeChange}
      onLayout={handleLayout}
      ListHeaderComponent={header ?? undefined}
      ListEmptyComponent={emptyView}
      ListFooterComponent={footer}
    />
  )
}

const styles = StyleSheet.create({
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
