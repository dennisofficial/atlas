import { EFontWeight, ETextRole, Text } from '@dltech/atlas-ui-native'
import type { NativeStackHeaderItem, NativeStackNavigationOptions } from 'expo-router'
import { router } from 'expo-router'
import type { ReactNode } from 'react'
import { Platform } from 'react-native'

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
  safeStart = false,
  fill = false,
}: {
  leading?: NativeStackHeaderItem[]
  lead?: ReactNode
  title: ReactNode
  glassTitle?: boolean
  titleButtons: number
  barWidth: number
  safeStart?: boolean
  fill?: boolean
}): NativeStackNavigationOptions => {
  const iosLead = Platform.OS === 'ios' ? lead : undefined
  const titleElement = (
    <FittedLeadingTitle
      lead={iosLead}
      title={title}
      glassTitle={glassTitle}
      buttons={titleButtons}
      barWidth={barWidth}
      safeStart={safeStart}
      fill={fill}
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
