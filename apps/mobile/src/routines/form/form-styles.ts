import { EFontFamily, EFontWeight, fontFaceNames } from '@dltech/atlas-ui/tokens'
import { StyleSheet } from 'react-native'

export const formStyles = StyleSheet.create({
  mono: {
    fontFamily: fontFaceNames[EFontFamily.Mono][EFontWeight.Regular],
  },
  prompt: {
    minHeight: 160,
    textAlignVertical: 'top',
  },
})
