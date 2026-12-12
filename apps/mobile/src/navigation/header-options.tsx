import { EFontWeight, ETextRole, Text } from '@dltech/atlas-ui-native'
import type { NativeStackHeaderItem, NativeStackNavigationOptions } from 'expo-router'
import { router } from 'expo-router'
import { Fragment, type ReactNode } from 'react'
import { Platform, StyleSheet, View } from 'react-native'

import { AccountButton } from './account-button'
import { FittedLeadingTitle } from './fitted-leading-title'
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
  titleButtons,
  barWidth,
}: {
  leading?: NativeStackHeaderItem[]
  lead?: ReactNode
  title: ReactNode
  glassTitle?: boolean
  titleButtons: number
  barWidth: number
}): NativeStackNavigationOptions => {
  const iosLead = Platform.OS === 'ios' ? lead : undefined
  const titleElement = (
    <FittedLeadingTitle
      lead={iosLead}
      title={title}
      glassTitle={glassTitle}
      buttons={titleButtons}
      barWidth={barWidth}
    />
  )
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

export type TabHeaderAction = {
  key: string
  item: NativeStackHeaderItem
  fallback: ReactNode
}

const TabHeaderFallbackActions = ({ actions }: { actions: readonly TabHeaderAction[] }) => (
  <View style={styles.fallbackActions}>
    <NewSessionButton />
    {actions.map((action) => (
      <Fragment key={action.key}>{action.fallback}</Fragment>
    ))}
  </View>
)

export const tabHeaderOptionsOf = ({
  title,
  barWidth,
  actions = [],
  searchable = false,
}: {
  title: string
  barWidth: number
  actions?: readonly TabHeaderAction[]
  searchable?: boolean
}): NativeStackNavigationOptions => ({
  title,
  ...leadingHeaderOptionsOf({
    lead: <AccountButton />,
    title: <TabHeaderTitle title={title} />,
    glassTitle: true,
    titleButtons: 2 + actions.length + (searchable ? 1 : 0),
    barWidth,
  }),
  headerLeft: Platform.OS === 'ios' ? undefined : () => <AccountButton />,
  headerRight:
    Platform.OS === 'ios' ? undefined : () => <TabHeaderFallbackActions actions={actions} />,
  unstable_headerRightItems:
    Platform.OS === 'ios'
      ? () => [newSessionHeaderItemOf(), ...actions.map((action) => action.item)]
      : undefined,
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
  fallbackActions: {
    alignItems: 'center',
    flexDirection: 'row',
  },
})
