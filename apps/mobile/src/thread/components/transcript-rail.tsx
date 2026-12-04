import * as Haptics from 'expo-haptics'
import {
  type RefObject,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react'
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'

import type { RailPromptMark } from '@dltech/atlas-client/stream'

import type { ThreadRow } from '../row-types'
import type { TScrollMetrics } from '../tail-follow'
import {
  nearestRailIndex,
  RAIL_HIDE_MS,
  RAIL_HIT_WIDTH,
  railBandOf,
  railFocusOf,
  RAIL_VIEWPORT_PUBLISH_MS,
  railSpansOf,
  railTicksOf,
  railWindowTopOf,
} from './transcript-rail-model'
import { TranscriptRailTicks } from './transcript-rail-ticks'
import { useReduceMotion } from './use-reduce-motion'

const FADE_MS = 160

type TRailScrollEvent = { nativeEvent: TScrollMetrics }

type TViewport = { top: number; height: number }

export type TranscriptRailHandle = {
  handleScroll: (event: TRailScrollEvent) => void
  handleScrollStart: () => void
  measureRow: (args: { id: string; height: number }) => void
}

export const TranscriptRail = ({
  rows,
  marks,
  windowFirstId,
  topInset,
  bottomInset,
  handle,
  onJump,
  onVisibleChange,
}: {
  rows: readonly ThreadRow[]
  marks: readonly RailPromptMark[]
  windowFirstId: string | undefined
  topInset: number
  bottomInset: number
  handle: RefObject<TranscriptRailHandle | null>
  onJump: (args: { key: string }) => void
  onVisibleChange: (visible: boolean) => void
}) => {
  const reduceMotion = useReduceMotion()
  const heights = useRef(new Map<string, number>())
  const metrics = useRef<TViewport>({ top: 0, height: 0 })
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastPublish = useRef(0)
  const scrubIndex = useRef<number | null>(null)
  const live = useRef(false)
  const onJumpRef = useRef(onJump)
  const [measured, setMeasured] = useState(0)
  const [railWidth, setRailWidth] = useState(0)
  const [railHeight, setRailHeight] = useState(0)
  const [viewport, setViewport] = useState<TViewport>({ top: 0, height: 0 })
  const [shown, setShown] = useState(false)
  const [scrub, setScrub] = useState<{ index: number; y: number } | null>(null)
  const opacity = useSharedValue(0)

  useEffect(() => {
    opacity.value = reduceMotion
      ? shown
        ? 1
        : 0
      : withTiming(shown ? 1 : 0, { duration: FADE_MS })
  }, [opacity, reduceMotion, shown])

  useEffect(() => {
    onJumpRef.current = onJump
  }, [onJump])

  const setLive = useCallback(
    (next: boolean) => {
      if (live.current === next) return
      live.current = next
      setShown(next)
      onVisibleChange(next)
    },
    [onVisibleChange],
  )

  const scheduleHide = useCallback(() => {
    if (hideTimer.current !== null) clearTimeout(hideTimer.current)
    hideTimer.current = setTimeout(() => {
      hideTimer.current = null
      scrubIndex.current = null
      setScrub(null)
      setLive(false)
    }, RAIL_HIDE_MS)
  }, [setLive])

  useEffect(
    () => () => {
      if (hideTimer.current !== null) clearTimeout(hideTimer.current)
    },
    [],
  )

  const holdRail = useCallback(() => {
    if (hideTimer.current === null) return
    clearTimeout(hideTimer.current)
    hideTimer.current = null
  }, [])

  const handleScroll = useCallback(
    (event: TRailScrollEvent) => {
      const { contentOffset, layoutMeasurement } = event.nativeEvent
      metrics.current = { top: contentOffset.y, height: layoutMeasurement.height }
      if (!live.current) return
      const now = Date.now()
      if (now - lastPublish.current < RAIL_VIEWPORT_PUBLISH_MS) return
      lastPublish.current = now
      setViewport(metrics.current)
      scheduleHide()
    },
    [scheduleHide],
  )

  const handleScrollStart = useCallback(() => {
    setLive(true)
    lastPublish.current = Date.now()
    setViewport(metrics.current)
    scheduleHide()
  }, [scheduleHide, setLive])

  const measureRow = useCallback((args: { id: string; height: number }) => {
    const current = heights.current.get(args.id)
    if (current !== undefined && Math.abs(current - args.height) < 0.5) return
    heights.current.set(args.id, args.height)
    setMeasured((count) => count + 1)
  }, [])

  useImperativeHandle(handle, () => ({ handleScroll, handleScrollStart, measureRow }), [
    handleScroll,
    handleScrollStart,
    measureRow,
  ])

  const spans = useMemo(() => railSpansOf({ rows, heights: heights.current }), [rows, measured])
  const ticks = useMemo(() => railTicksOf({ marks, rows, spans }), [marks, rows, spans])
  const band = useMemo(
    () => railBandOf({ height: railHeight, topInset, bottomInset }),
    [bottomInset, railHeight, topInset],
  )
  const windowTop = useMemo(
    () => railWindowTopOf({ rows, spans, rowId: windowFirstId }),
    [rows, spans, windowFirstId],
  )

  const focus = useMemo(
    () =>
      railFocusOf({
        offsets: ticks.map((tick) => tick.offset),
        viewTop: windowTop + viewport.top,
        viewportHeight: viewport.height,
      }).map((value, index) => (ticks[index]?.mark.loaded === false ? 0 : value)),
    [ticks, viewport, windowTop],
  )

  const jumpTo = useCallback(
    (index: number) => {
      const tick = ticks[index]
      if (tick === undefined) return
      onJumpRef.current({ key: tick.mark.key })
    },
    [ticks],
  )

  const scrubAt = useCallback(
    (y: number) => {
      const index = nearestRailIndex({
        positions: ticks.map((tick) => tick.position),
        y,
        band,
      })
      if (index === undefined) return
      const changed = scrubIndex.current !== index
      scrubIndex.current = index
      setScrub({ index, y })
      if (changed) void Haptics.selectionAsync().catch(() => undefined)
    },
    [band, ticks],
  )

  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .minDistance(0)
        .onBegin((event) => {
          setLive(true)
          holdRail()
          scrubAt(event.y)
        })
        .onUpdate((event) => {
          holdRail()
          scrubAt(event.y)
        })
        .onEnd(() => {
          if (scrubIndex.current !== null) jumpTo(scrubIndex.current)
        })
        .onFinalize(() => {
          scrubIndex.current = null
          setScrub(null)
          scheduleHide()
        }),
    [holdRail, jumpTo, scheduleHide, scrubAt, setLive],
  )

  const handleRailLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout
    setRailWidth(width)
    setRailHeight(height)
  }, [])

  const animStyle = useAnimatedStyle(() => ({ opacity: opacity.value }))

  if (ticks.length === 0) return null

  return (
    <View pointerEvents="box-none" style={styles.layer} onLayout={handleRailLayout}>
      <Animated.View pointerEvents="none" style={[styles.layer, animStyle]}>
        <TranscriptRailTicks
          ticks={ticks}
          activeIndex={scrub === null ? null : scrub.index}
          scrubY={scrub === null ? null : scrub.y}
          railWidth={railWidth}
          band={band}
          focus={focus}
        />
      </Animated.View>
      <GestureDetector gesture={gesture}>
        <View
          style={styles.strip}
          pointerEvents={shown ? 'auto' : 'none'}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
      </GestureDetector>
    </View>
  )
}

const styles = StyleSheet.create({
  layer: {
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  strip: {
    bottom: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    width: RAIL_HIT_WIDTH,
  },
})
