import { type Hinge, useHinge } from 'expo-hinge'
import { useVerticalBarEdgeIOS } from 'expo-status-bar'
import { useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { sideColumnInsetOf } from '../../layout/posture'
import { useContentWidth } from '../../layout/use-content-width'
import { usePosture } from '../../layout/use-posture'
import { leadingTitleWidthOf } from '../../navigation/header-leading'
import type { TJsLayout } from './layout-report'

const SESSION_TITLE_BUTTONS = 1

const hingeLabelOf = (hinge: Hinge | null): string =>
  hinge === null ? 'null' : `${hinge.status} at ${Math.round(hinge.angle)} degrees`

export const useJsLayout = (): TJsLayout => {
  const { width, height } = useWindowDimensions()
  const safeAreaInsets = useSafeAreaInsets()
  const contentWidth = useContentWidth()
  const posture = usePosture()
  const verticalBarEdge = useVerticalBarEdgeIOS()
  const hinge = useHinge()
  return {
    windowWidth: width,
    windowHeight: height,
    safeAreaInsets,
    contentWidth,
    sideColumnInset: sideColumnInsetOf(safeAreaInsets),
    sessionsList: posture.sessionsList,
    verticalBarEdge,
    hinge: hingeLabelOf(hinge),
    pillWidth: leadingTitleWidthOf({ barWidth: contentWidth, buttons: SESSION_TITLE_BUTTONS }),
  }
}
