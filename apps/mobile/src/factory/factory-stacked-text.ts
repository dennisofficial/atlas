import { useWindowDimensions } from 'react-native'

const STACKED_FONT_SCALE = 1.35

export const useStackedText = (): boolean => useWindowDimensions().fontScale >= STACKED_FONT_SCALE
