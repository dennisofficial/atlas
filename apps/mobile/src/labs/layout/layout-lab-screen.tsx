import { useTheme } from '@dltech/atlas-ui-native'
import { useCallback, useMemo, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { DuoLayoutProbe } from './duo-layout-probe'
import { overlayLayersOf } from './layout-geometry'
import { LayoutLabList } from './layout-lab-list'
import { LayoutOverlay } from './layout-overlay'
import type { TLayoutReport } from './layout-report'
import { sectionsOf } from './layout-rows'
import { useJsLayout } from './use-js-layout'

const FALLBACK_ORIGIN = { x: 0, y: 0, width: 0, height: 0 }

export const LayoutLabScreen = () => {
  const theme = useTheme()
  const js = useJsLayout()
  const [report, setReport] = useState<TLayoutReport>()
  const handleReport = useCallback((next: TLayoutReport) => setReport(next), [])
  const sections = useMemo(() => sectionsOf({ report, js }), [report, js])
  const layers = useMemo(
    () => (report === undefined ? [] : overlayLayersOf({ report, js })),
    [report, js],
  )
  const json = useMemo(() => JSON.stringify({ native: report, js }, null, 2), [report, js])
  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <LayoutLabList sections={sections} json={json} rightInset={js.sideColumnInset} />
      <LayoutOverlay layers={layers} origin={report?.probe.frame ?? FALLBACK_ORIGIN} />
      <DuoLayoutProbe onReport={handleReport} />
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
})
