import { useTheme, withAlpha } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { StyleSheet, View } from 'react-native'

import { TranscriptRailPreview } from './transcript-rail-preview'
import {
  RAIL_TICK_HEIGHT,
  RAIL_TICK_SCRUB_HEIGHT,
  RAIL_TICK_SCRUB_WIDTH,
  RAIL_TICK_WIDTH,
  railTickTopOf,
  type RailTick,
} from './transcript-rail-model'

const TICK_REST_ALPHA = 0.32

const tickAlphaOf = (focus: number): number => TICK_REST_ALPHA + (1 - TICK_REST_ALPHA) * focus

export const TranscriptRailTicks = ({
  ticks,
  activeIndex,
  scrubY,
  railWidth,
  railHeight,
  focus,
}: {
  ticks: readonly RailTick[]
  activeIndex: number | null
  scrubY: number | null
  railWidth: number
  railHeight: number
  focus: readonly number[]
}) => {
  const theme = useTheme()
  const scrubbed = activeIndex === null ? undefined : ticks[activeIndex]?.mark
  return (
    <>
      {ticks.map((tick, index) => {
        const active = activeIndex === index
        const height = active ? RAIL_TICK_SCRUB_HEIGHT : RAIL_TICK_HEIGHT
        const lit = active ? 1 : tickAlphaOf(focus[index] ?? 0)
        return (
          <View
            key={tick.mark.key}
            style={[
              styles.tick,
              {
                top:
                  railTickTopOf({ position: tick.position, height: railHeight }) -
                  (height - RAIL_TICK_HEIGHT) / 2,
                width: active ? RAIL_TICK_SCRUB_WIDTH : RAIL_TICK_WIDTH,
                height,
                backgroundColor: withAlpha({ color: theme.foreground, alpha: lit }),
              },
            ]}
          />
        )
      })}
      {scrubY === null || scrubbed === undefined ? null : (
        <TranscriptRailPreview
          key={scrubbed.key}
          mark={scrubbed}
          y={scrubY}
          railWidth={railWidth}
          railHeight={railHeight}
        />
      )}
    </>
  )
}

const styles = StyleSheet.create({
  tick: {
    borderRadius: RAIL_TICK_HEIGHT,
    position: 'absolute',
    right: space(1.5),
  },
})
