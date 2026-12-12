import { useTheme } from '@dltech/atlas-ui-native'
import { Stack } from 'expo-router'

import { ContentSideInsetLayout } from '../layout/side-inset-frame'
import { useContentWidth } from '../layout/use-content-width'
import { barHeaderOptionsOf, usesGlassHeader } from './glass-header'
import { type TabHeaderAction, tabHeaderOptionsOf } from './header-options'

export const TabRootStack = ({
  title,
  actions,
  pushed = [],
  searchable = false,
}: {
  title: string
  actions?: readonly TabHeaderAction[]
  pushed?: readonly string[]
  searchable?: boolean
}) => {
  const theme = useTheme()
  const contentWidth = useContentWidth()
  return (
    <Stack
      screenOptions={{
        contentStyle: { backgroundColor: theme.sidebar },
        ...barHeaderOptionsOf({
          glass: usesGlassHeader(),
          background: theme.sidebar,
          foreground: theme.foreground,
        }),
      }}
      screenLayout={ContentSideInsetLayout}
    >
      <Stack.Screen
        name="index"
        options={{
          ...tabHeaderOptionsOf({ title, barWidth: contentWidth, actions, searchable }),
          animation: 'none',
        }}
      />
      {pushed.map((name) => (
        <Stack.Screen key={name} name={name} options={{ animation: 'default' }} />
      ))}
    </Stack>
  )
}
