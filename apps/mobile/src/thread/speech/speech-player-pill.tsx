import {
  ESpeechClip,
  type ISpeechPlayerState,
  speechPositionMs,
  speechTicks,
  speechTotalMs,
  SPEECH_RATES,
  type TSpeechRate,
} from '@dltech/atlas-core'
import { radius, space } from '@dltech/atlas-ui/tokens'
import { ETextRole, ETextTone, Icon, Spinner, Text, useTheme } from '@dltech/atlas-ui-native'
import { ChevronLeft, ChevronRight, Pause, Play, X } from 'lucide-react-native'
import { useState } from 'react'
import {
  type LayoutChangeEvent,
  PanResponder,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native'

const WIDE_MIN_WIDTH = 600

const pad = (value: number): string => value.toString().padStart(2, '0')

export const clockOf = ({ seconds }: { seconds: number }): string => {
  const whole = Math.max(0, Math.round(seconds))
  return `${Math.floor(whole / 60)}:${pad(whole % 60)}`
}

const rateLabelOf = (rate: TSpeechRate): string => `${rate}\u00d7`

const Track = ({
  state,
  onSeekFraction,
}: {
  state: ISpeechPlayerState
  onSeekFraction: (fraction: number) => void
}) => {
  const theme = useTheme()
  const [width, setWidth] = useState(0)
  const total = speechTotalMs(state)
  const fraction = total <= 0 ? 0 : Math.min(1, speechPositionMs(state) / total)
  const ticks = speechTicks(state)
  const seek = (x: number) => {
    if (width <= 0) return
    onSeekFraction(Math.min(1, Math.max(0, x / width)))
  }
  const responder = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: (event) => seek(event.nativeEvent.locationX),
    onPanResponderMove: (event) => seek(event.nativeEvent.locationX),
  })
  const handleLayout = (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)
  return (
    <View
      onLayout={handleLayout}
      style={styles.track}
      {...responder.panHandlers}
      accessibilityRole="adjustable"
      accessibilityLabel="Playback position"
    >
      <View style={[styles.trackRail, { backgroundColor: theme.border }]} />
      <View
        style={[
          styles.trackFill,
          { backgroundColor: theme.primary, width: `${Math.round(fraction * 100)}%` as const },
        ]}
      />
      {ticks.map((tick) => (
        <View
          key={tick.toFixed(4)}
          style={[styles.tick, { backgroundColor: theme.mutedForeground, left: `${tick * 100}%` }]}
        />
      ))}
      <View
        style={[
          styles.knob,
          { backgroundColor: theme.primary, left: `${Math.round(fraction * 100)}%` as const },
        ]}
      />
    </View>
  )
}

export const SpeechPlayerPill = ({
  state,
  onToggle,
  onBack,
  onForward,
  onSeekFraction,
  onRate,
  onClose,
}: {
  state: ISpeechPlayerState
  onToggle: () => void
  onBack: () => void
  onForward: () => void
  onSeekFraction: (fraction: number) => void
  onRate: (rate: TSpeechRate) => void
  onClose: () => void
}) => {
  const theme = useTheme()
  const { width } = useWindowDimensions()
  const wide = width >= WIDE_MIN_WIDTH
  const [menuOpen, setMenuOpen] = useState(false)
  const loading = state.clips[state.index] === ESpeechClip.Loading
  const position = speechPositionMs(state)
  const total = speechTotalMs(state)
  const remaining = total <= 0 ? 0 : (total - position) / 1000 / state.rate

  return (
    <View style={[styles.pill, { backgroundColor: theme.card, borderColor: theme.border }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={state.playing ? 'Pause' : 'Play'}
        hitSlop={8}
        onPress={onToggle}
        style={styles.button}
      >
        {loading ? (
          <Spinner color={theme.foreground} />
        ) : (
          <Icon icon={state.playing ? Pause : Play} color={theme.foreground} size={18} />
        )}
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back one sentence"
        hitSlop={8}
        onPress={onBack}
        style={styles.button}
      >
        <Icon icon={ChevronLeft} color={theme.mutedForeground} size={18} />
      </Pressable>
      {wide ? (
        <Text size={ETextRole.Xs} tone={ETextTone.Muted} style={styles.time}>
          {clockOf({ seconds: position / 1000 })}
        </Text>
      ) : null}
      <Track state={state} onSeekFraction={onSeekFraction} />
      <Text size={ETextRole.Xs} tone={ETextTone.Muted} style={styles.time}>
        {wide ? clockOf({ seconds: total / 1000 }) : `-${clockOf({ seconds: remaining })}`}
      </Text>
      {wide ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Forward one sentence"
          hitSlop={8}
          onPress={onForward}
          style={styles.button}
        >
          <Icon icon={ChevronRight} color={theme.mutedForeground} size={18} />
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Reading speed"
        onPress={() => setMenuOpen((open) => !open)}
        style={[styles.speed, { borderColor: theme.border }]}
      >
        <Text size={ETextRole.Xs} tone={ETextTone.Primary}>
          {rateLabelOf(state.rate)}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close read aloud"
        hitSlop={8}
        onPress={onClose}
        style={styles.button}
      >
        <Icon icon={X} color={theme.mutedForeground} size={18} />
      </Pressable>
      {menuOpen ? (
        <View style={[styles.menu, { backgroundColor: theme.card, borderColor: theme.border }]}>
          {SPEECH_RATES.map((rate) => (
            <Pressable
              key={rate}
              accessibilityRole="button"
              onPress={() => {
                onRate(rate)
                setMenuOpen(false)
              }}
              style={[
                styles.menuItem,
                rate === state.rate ? { backgroundColor: theme.accent } : null,
              ]}
            >
              <Text size={ETextRole.Sm} tone={ETextTone.Foreground}>
                {rateLabelOf(rate)}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  pill: {
    alignItems: 'center',
    borderRadius: radius(2),
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: space(1.5),
    paddingHorizontal: space(2),
    paddingVertical: space(1.5),
  },
  button: {
    alignItems: 'center',
    height: 32,
    justifyContent: 'center',
    width: 32,
  },
  track: {
    flex: 1,
    height: 24,
    justifyContent: 'center',
  },
  trackRail: {
    borderRadius: 1,
    height: 3,
  },
  trackFill: {
    borderRadius: 1,
    height: 3,
    position: 'absolute',
  },
  tick: {
    height: 7,
    marginLeft: -0.5,
    position: 'absolute',
    width: 1,
  },
  knob: {
    borderRadius: 5,
    height: 10,
    marginLeft: -5,
    position: 'absolute',
    width: 10,
  },
  time: {
    fontVariant: ['tabular-nums'],
    minWidth: 42,
    textAlign: 'center',
  },
  speed: {
    borderRadius: radius(1),
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space(1.5),
    paddingVertical: space(0.5),
  },
  menu: {
    borderRadius: radius(1.5),
    borderWidth: StyleSheet.hairlineWidth,
    bottom: space(10),
    position: 'absolute',
    right: space(2),
  },
  menuItem: {
    paddingHorizontal: space(3),
    paddingVertical: space(1.5),
  },
})
