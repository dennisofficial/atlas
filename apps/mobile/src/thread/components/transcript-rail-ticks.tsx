import { ETextRole, Text, useTheme, withAlpha } from '@dltech/atlas-ui-native'
import { radius, space } from '@dltech/atlas-ui/tokens'
import { StyleSheet, View } from 'react-native'

import {
  previewTopOf,
  RAIL_HIT_WIDTH,
  RAIL_PREVIEW_HEIGHT,
  RAIL_PREVIEW_WIDTH,
  RAIL_TICK_HEIGHT,
  RAIL_TICK_SCRUB_HEIGHT,
  RAIL_TICK_SCRUB_WIDTH,
  RAIL_TICK_WIDTH,
  type RailTick,
  railTickTopOf,
} from './transcript-rail-model'

const TICK_REST_ALPHA = 0.32

const tickAlphaOf = (focus: number): number => TICK_REST_ALPHA + (1 - TICK_REST_ALPHA) * focus

export const TranscriptRailTicks = ({
  ticks,
  activeIndex,
  scrubY,
  railHeight,
  focus,
}: {
  ticks: readonly RailTick[]
  activeIndex: number | null
  scrubY: number | null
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
        <View
          style={[
            styles.preview,
            {
              top: previewTopOf({
                y: scrubY,
                height: railHeight,
                cardHeight: RAIL_PREVIEW_HEIGHT,
              }),
              backgroundColor: theme.popover,
              borderColor: theme.border,
            },
          ]}
        >
          <Text size={ETextRole.Sm} numberOfLines={2}>
            {scrubbed.preview}
          </Text>
        </View>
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
  preview: {
    borderRadius: radius(1.4),
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: space(3),
    paddingVertical: space(2),
    position: 'absolute',
    right: RAIL_HIT_WIDTH + space(2),
    width: RAIL_PREVIEW_WIDTH,
  },
})
