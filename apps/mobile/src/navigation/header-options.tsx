import { EFontWeight, ETextRole, Text } from '@dltech/atlas-ui-native'
import type { NativeStackHeaderItem, NativeStackNavigationOptions } from 'expo-router'
import { router } from 'expo-router'
import type { ReactNode } from 'react'
import { Platform, StyleSheet, View } from 'react-native'

import { AccountButton } from './account-button'
import { FillBarTitle } from './fill-bar-title'
import { LEAD_GAP, leadingTitleWidthOf } from './header-leading'
import { NewSessionButton } from './new-session-button'

export const TabHeaderTitle = ({ title }: { title: string }) => (
  <Text size={ETextRole.Base} weight={EFontWeight.Semibold} numberOfLines={1}>
    {title}
  </Text>
)

export const newSessionHeaderItemOf = (): NativeStackHeaderItem => ({
  type: 'button',
  label: 'New session',
  icon: { type: 'sfSymbol', name: 'plus' },
  accessibilityLabel: 'New session',
  onPress: () => router.push('/new'),
})

export const leadingHeaderOptionsOf = ({
  leading = [],
  lead,
  title,
  glassTitle = false,
  fillsBar = false,
  titleButtons,
  barWidth,
}: {
  leading?: NativeStackHeaderItem[]
  lead?: ReactNode
  title: ReactNode
  glassTitle?: boolean
  fillsBar?: boolean
  titleButtons: number
  barWidth: number
}): NativeStackNavigationOptions => {
  const iosLead = Platform.OS === 'ios' ? lead : undefined
  const titleWidth = leadingTitleWidthOf({ barWidth, buttons: titleButtons })
  const titleElement = (
    <View
      style={[
        styles.title,
        glassTitle ? styles.glassTitle : null,
        glassTitle && iosLead !== undefined ? styles.glassTitleWithLead : null,
        { maxWidth: titleWidth },
      ]}
    >
      {iosLead}
      <View style={styles.titleText}>{title}</View>
    </View>
  )
  if (fillsBar && Platform.OS === 'ios') {
    return {
      headerTitle: () => <FillBarTitle lead={iosLead} title={title} estimatedWidth={titleWidth} />,
      unstable_headerLeftItems: () => [...leading],
    }
  }
  return {
    headerTitle: Platform.OS === 'ios' ? '' : () => titleElement,
    unstable_headerLeftItems: () => [
      ...leading,
      {
        type: 'custom',
        element: titleElement,
        hidesSharedBackground: !glassTitle,
        visibilityPriority: 'high',
      },
    ],
  }
}

export const tabHeaderOptionsOf = ({
  title,
  barWidth,
}: {
  title: string
  barWidth: number
}): NativeStackNavigationOptions => ({
  title,
  ...leadingHeaderOptionsOf({
    lead: <AccountButton />,
    title: <TabHeaderTitle title={title} />,
    glassTitle: true,
    titleButtons: 2,
    barWidth,
  }),
  headerLeft: Platform.OS === 'ios' ? undefined : () => <AccountButton />,
  headerRight: Platform.OS === 'ios' ? undefined : () => <NewSessionButton />,
  unstable_headerRightItems: Platform.OS === 'ios' ? () => [newSessionHeaderItemOf()] : undefined,
})

export const pushedHeaderOptionsOf = ({
  title,
  barWidth,
  buttons = 1,
}: {
  title: string
  barWidth: number
  buttons?: number
}): NativeStackNavigationOptions => ({
  title,
  headerBackVisible: true,
  headerBackButtonDisplayMode: 'minimal',
  ...leadingHeaderOptionsOf({
    title: <TabHeaderTitle title={title} />,
    glassTitle: true,
    titleButtons: buttons,
    barWidth,
  }),
})

const styles = StyleSheet.create({
  title: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 1,
    gap: LEAD_GAP,
  },
  titleText: {
    flexShrink: 1,
  },
  glassTitle: {
    paddingHorizontal: 12,
  },
  glassTitleWithLead: {
    paddingLeft: 4,
  },
})
