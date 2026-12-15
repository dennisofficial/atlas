import { useHeaderHeight } from 'expo-router/build/react-navigation/elements/index'
import { useCallback, useState } from 'react'
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { usesGlassHeader } from '../navigation/glass-header'
import { DetailsBody, type TDetailsBodyProps } from './details-body'
import { DetailsCard } from './details-card'
import { detailsCardFrameOf } from './details-card-frame'
import { refreshKeyOf } from './sections/context-model'
import { usePublishContextRefreshKey } from './sections/use-context-refresh-key'
import { usePublishShellTails } from './sections/use-shell-tails'

export const SessionDetailsLayer = ({
  open,
  onClose,
  bottomInset,
  ...body
}: TDetailsBodyProps & {
  open: boolean
  onClose: () => void
  bottomInset: number
}) => {
  usePublishShellTails({ sessionId: body.sessionId, tails: body.feed.shellTails })
  usePublishContextRefreshKey({
    sessionId: body.sessionId,
    refreshKey: refreshKeyOf({ changed: body.feed.contextChanged, turnEnds: body.feed.turnEnds }),
  })
  const headerHeight = useHeaderHeight()
  const insets = useSafeAreaInsets()
  const [size, setSize] = useState({ width: 0, height: 0 })
  const handleLayout = useCallback(({ nativeEvent }: LayoutChangeEvent) => {
    setSize({ width: nativeEvent.layout.width, height: nativeEvent.layout.height })
  }, [])
  const frame = detailsCardFrameOf({
    screenWidth: size.width - insets.left - insets.right,
    screenHeight: size.height,
    headerBottom: usesGlassHeader() ? headerHeight : 0,
    bottomInset,
    sideInset: insets.right,
  })
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none" onLayout={handleLayout}>
      <DetailsCard open={open} onClose={onClose} frame={frame}>
        <DetailsBody {...body} />
      </DetailsCard>
    </View>
  )
}
