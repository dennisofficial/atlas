import type { PromptMark } from '@dltech/atlas-client/transcript'
import { Bubble, Markdown, useTheme } from '@dltech/atlas-ui-native'
import { space } from '@dltech/atlas-ui/tokens'
import { useState } from 'react'
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'

import { previewTopOf, RAIL_HIT_WIDTH, railPreviewSizeOf } from './transcript-rail-model'

const FADE_HEIGHT = 40
const FADE_ID = 'transcript-rail-preview-fade'

const Fade = () => {
  const theme = useTheme()
  return (
    <Svg pointerEvents="none" style={styles.fade} width="100%" height={FADE_HEIGHT}>
      <Defs>
        <LinearGradient id={FADE_ID} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={theme.muted} stopOpacity={0} />
          <Stop offset="1" stopColor={theme.muted} stopOpacity={1} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${FADE_ID})`} />
    </Svg>
  )
}

export const TranscriptRailPreview = ({
  mark,
  y,
  railWidth,
  railHeight,
}: {
  mark: PromptMark
  y: number
  railWidth: number
  railHeight: number
}) => {
  const size = railPreviewSizeOf({ width: railWidth, height: railHeight })
  const [cardHeight, setCardHeight] = useState(0)
  const [contentHeight, setContentHeight] = useState(0)
  const clipped = contentHeight > size.maxHeight

  const handleCardLayout = (event: LayoutChangeEvent) => {
    setCardHeight(event.nativeEvent.layout.height)
  }
  const handleContentLayout = (event: LayoutChangeEvent) => {
    setContentHeight(event.nativeEvent.layout.height)
  }

  return (
    <View
      pointerEvents="none"
      onLayout={handleCardLayout}
      style={[
        styles.card,
        {
          width: size.width,
          top: previewTopOf({
            y,
            height: railHeight,
            cardHeight: cardHeight === 0 ? size.maxHeight : cardHeight,
          }),
        },
      ]}
    >
      <Bubble style={clipped ? [styles.bubble, { maxHeight: size.maxHeight }] : styles.bubble}>
        <View onLayout={handleContentLayout}>
          <Markdown value={mark.text} breaks />
        </View>
        {clipped ? <Fade /> : null}
      </Bubble>
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'flex-end',
    position: 'absolute',
    right: RAIL_HIT_WIDTH + space(2),
  },
  bubble: {
    maxWidth: '100%',
    overflow: 'hidden',
  },
  fade: {
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
  },
})
