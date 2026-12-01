import { StyleSheet, Text, View } from 'react-native'

import { EOverlayStyle, localRectOf, type TOverlayLayer } from './layout-geometry'
import type { TRect } from './layout-report'

const FILL_ALPHA = '55'
const FAINT_ALPHA = '26'
const LABEL_HEIGHT = 12

const faintOf = (layer: TOverlayLayer): boolean =>
  layer.style === EOverlayStyle.Fill && layer.rect.height > 200

const OverlayRect = ({
  layer,
  origin,
  slot,
}: {
  layer: TOverlayLayer
  origin: TRect
  slot: number
}) => {
  const rect = localRectOf({ rect: layer.rect, origin })
  const filled = layer.style === EOverlayStyle.Fill
  return (
    <View
      pointerEvents="none"
      style={[
        styles.rect,
        {
          left: rect.x,
          top: rect.y,
          width: rect.width,
          height: rect.height,
          borderColor: layer.color,
          borderStyle: layer.style === EOverlayStyle.Dashed ? 'dashed' : 'solid',
          backgroundColor: filled
            ? `${layer.color}${faintOf(layer) ? FAINT_ALPHA : FILL_ALPHA}`
            : 'transparent',
        },
      ]}
    >
      <Text
        numberOfLines={1}
        style={[styles.label, { color: layer.color, top: slot * LABEL_HEIGHT }]}
      >
        {layer.label}
      </Text>
    </View>
  )
}

export const LayoutOverlay = ({ layers, origin }: { layers: TOverlayLayer[]; origin: TRect }) => (
  <View pointerEvents="none" style={StyleSheet.absoluteFill}>
    {layers.map((layer, index) => (
      <OverlayRect key={layer.key} layer={layer} origin={origin} slot={index % 3} />
    ))}
  </View>
)

const styles = StyleSheet.create({
  rect: {
    borderWidth: 1,
    overflow: 'visible',
    position: 'absolute',
  },
  label: {
    fontFamily: 'Menlo',
    fontSize: 9,
    fontWeight: '700',
    left: 2,
    position: 'absolute',
    width: 400,
  },
})
