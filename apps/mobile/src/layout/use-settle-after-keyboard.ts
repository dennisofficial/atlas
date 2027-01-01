import { useEffect, useRef } from 'react'
import {
  Keyboard,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native'

import { ESettle, settleOf } from './settle-after-keyboard'

export const useSettleAfterKeyboard = ({ top }: { top: number | undefined }) => {
  const scroll = useRef<ScrollViewInstance>(null)
  const settle = useRef(ESettle.None)
  const enabled = top !== undefined

  const handleScroll = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    settle.current = settleOf({
      offset: nativeEvent.contentOffset.y,
      content: nativeEvent.contentSize.height,
      viewport: nativeEvent.layoutMeasurement.height,
      top: top ?? 0,
    })
  }

  useEffect(() => {
    if (top === undefined) return
    const subscription = Keyboard.addListener('keyboardDidHide', () => {
      if (settle.current === ESettle.End) scroll.current?.scrollToEnd()
      if (settle.current === ESettle.Top) scroll.current?.scrollTo({ y: -top })
    })
    return () => subscription.remove()
  }, [top])

  return { scroll, handleScroll: enabled ? handleScroll : undefined }
}
