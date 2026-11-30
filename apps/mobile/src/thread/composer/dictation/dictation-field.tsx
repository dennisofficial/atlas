import { ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import { useRef } from 'react'
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  type ScrollViewInstance,
  type StyleProp,
  StyleSheet,
  type TextStyle,
} from 'react-native'

import { COMPOSER_TEXT_MAX_HEIGHT, COMPOSER_TEXT_MIN_HEIGHT } from '../composer-shape'
import { followsTranscript, isAtScrollEnd } from './dictation-follow'
import type { ITranscript } from './transcript-model'

export const DictationField = ({
  before = '',
  transcript,
  after = '',
  style,
}: {
  before?: string
  transcript: ITranscript
  after?: string
  style?: StyleProp<TextStyle>
}) => {
  const scroll = useRef<ScrollViewInstance>(null)
  const following = useRef(true)
  const head = `${before}${transcript.committed}`
  const gap = transcript.interim === '' || head === '' ? '' : ' '

  const handleContentSizeChange = () => {
    if (!followsTranscript({ following: following.current, after })) return
    scroll.current?.scrollToEnd({ animated: false })
  }

  const handleScrollBegin = () => {
    following.current = false
  }

  const handleScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    following.current = isAtScrollEnd(event.nativeEvent)
  }

  return (
    <ScrollView
      ref={scroll}
      scrollsToTop={false}
      style={styles.display}
      keyboardShouldPersistTaps="handled"
      onContentSizeChange={handleContentSizeChange}
      onScrollBeginDrag={handleScrollBegin}
      onScrollEndDrag={handleScrollEnd}
      onMomentumScrollEnd={handleScrollEnd}
    >
      <Text size={ETextRole.Reading} style={style}>
        {head}
        {transcript.interim === '' ? null : (
          <Text size={ETextRole.Reading} tone={ETextTone.Muted}>
            {`${gap}${transcript.interim}`}
          </Text>
        )}
        {after === '' ? null : after}
      </Text>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  display: {
    flexGrow: 0,
    maxHeight: COMPOSER_TEXT_MAX_HEIGHT,
    minHeight: COMPOSER_TEXT_MIN_HEIGHT,
  },
})
