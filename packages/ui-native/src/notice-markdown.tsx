import { ENoticeScroll, noticeScrollOf } from '@dltech/atlas-ui/lib/notice-scroll'
import { radius, space } from '@dltech/atlas-ui/tokens'
import { useRef, useState, type ReactNode } from 'react'
import {
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native'

import { withAlpha } from './color'
import { useTheme } from './use-theme'

export function NoticeMarkdown({ label, children }: { label: string; children: ReactNode }) {
  const { muted } = useTheme()
  const metrics = useRef({ clientHeight: 0, scrollHeight: 0, scrollTop: 0 })
  const [scroll, setScroll] = useState(ENoticeScroll.Fits)
  const scrollable = scroll !== ENoticeScroll.Fits
  const measure = () => setScroll(noticeScrollOf(metrics.current))
  const handleLayout = (event: LayoutChangeEvent) => {
    metrics.current.clientHeight = event.nativeEvent.layout.height
    measure()
  }
  const handleContentSizeChange = (_width: number, height: number) => {
    metrics.current.scrollHeight = height
    measure()
  }
  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    metrics.current.scrollTop = event.nativeEvent.contentOffset.y
    measure()
  }
  const transparent = withAlpha({ color: muted, alpha: 0 })
  return (
    <View style={[styles.box, { backgroundColor: muted }]}>
      <ScrollView
        accessibilityLabel={label}
        focusable={scrollable}
        scrollEnabled={scrollable}
        scrollsToTop={false}
        bounces={false}
        nestedScrollEnabled
        contentContainerStyle={styles.content}
        onLayout={handleLayout}
        onContentSizeChange={handleContentSizeChange}
        onScroll={handleScroll}
        scrollEventThrottle={16}
      >
        {children}
      </ScrollView>
      {scroll === ENoticeScroll.More ? (
        <View
          pointerEvents="none"
          style={[
            styles.fade,
            { backgroundImage: `linear-gradient(to bottom, ${transparent}, ${muted})` },
          ]}
        />
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  box: { maxHeight: space(64), borderRadius: radius(0.8), overflow: 'hidden' },
  content: { gap: space(4), padding: space(2) },
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: space(12) },
})
