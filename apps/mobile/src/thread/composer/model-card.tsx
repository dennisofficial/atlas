import { ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'
import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import { ComposerControls } from './composer-controls'
import { COMPOSER_FIELD_BORDER, COMPOSER_INSET, COMPOSER_TRIGGER_INSET } from './composer-shape'
import { ComposerSurface, composerSurfaceStyles } from './composer-surface'
import { CONTROLS_PADDING_BOTTOM, CONTROLS_PADDING_TOP } from './send-press'

export const ModelCard = ({
  notice,
  trailing,
  children,
}: {
  notice?: string | undefined
  trailing: ReactNode
  children: ReactNode
}) => (
  <ComposerSurface>
    {notice === undefined ? null : (
      <Text size={ETextRole.Xs} tone={ETextTone.Destructive} style={styles.notice}>
        {notice}
      </Text>
    )}
    <View style={[composerSurfaceStyles.field, styles.field]}>
      <ComposerControls trailing={trailing}>{children}</ComposerControls>
    </View>
  </ComposerSurface>
)

const styles = StyleSheet.create({
  field: {
    borderColor: 'transparent',
    paddingTop: CONTROLS_PADDING_BOTTOM - CONTROLS_PADDING_TOP,
  },
  notice: {
    paddingHorizontal: COMPOSER_FIELD_BORDER + COMPOSER_INSET + COMPOSER_TRIGGER_INSET,
    paddingTop: COMPOSER_INSET,
  },
})
