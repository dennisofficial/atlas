import { EFontFamily, ETextRole, ETextTone, Text, useTheme } from '@dltech/atlas-ui-native'
import { readingRole, space, typeScale } from '@dltech/atlas-ui/tokens'
import { useMemo } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { SvgXml } from 'react-native-svg'

import { mathSizeOf, mathSvgOf, mathXmlOf } from './math-svg'

const FONT_SIZE = typeScale[readingRole.body].fontSize

export const MathSource = ({ source }: { source: string }) => (
  <Text size={ETextRole.Sm} family={EFontFamily.Mono} tone={ETextTone.Muted}>
    {`$$${source}$$`}
  </Text>
)

export const MathView = ({ source, display }: { source: string; display: boolean }) => {
  const theme = useTheme()
  const math = useMemo(() => {
    const parsed = mathSvgOf({ source, display })
    if (parsed === null) return null
    return {
      xml: mathXmlOf({ math: parsed, color: theme.foreground }),
      viewBox: parsed.viewBox,
      ...mathSizeOf({
        widthEx: parsed.widthEx,
        heightEx: parsed.heightEx,
        fontSize: FONT_SIZE,
      }),
    }
  }, [source, display, theme.foreground])

  if (math === null) return <MathSource source={source} />

  const drawing = (
    <SvgXml
      xml={math.xml}
      viewBox={math.viewBox}
      width={math.width}
      height={math.height}
      accessibilityLabel={source}
    />
  )

  if (!display) return drawing

  return (
    <ScrollView
      horizontal
      scrollsToTop={false}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.blockContent}
    >
      <View style={styles.block}>{drawing}</View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  block: {
    paddingVertical: space(1),
  },
  blockContent: {
    flexGrow: 1,
    justifyContent: 'center',
  },
})
