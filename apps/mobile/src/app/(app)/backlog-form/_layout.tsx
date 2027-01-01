import { useTheme } from '@dltech/atlas-ui-native'
import { Stack, useGlobalSearchParams } from 'expo-router'

import { ContentSideInsetLayout } from '../../../layout/side-inset-frame'
import { barHeaderOptionsOf, usesGlassHeader } from '../../../navigation/glass-header'

export default function BacklogFormLayout() {
  const theme = useTheme()
  const { number } = useGlobalSearchParams<{ number?: string }>()
  return (
    <Stack
      screenOptions={{
        contentStyle: { backgroundColor: theme.background },
        ...barHeaderOptionsOf({
          glass: usesGlassHeader(),
          background: theme.background,
          foreground: theme.foreground,
        }),
      }}
      screenLayout={ContentSideInsetLayout}
    >
      <Stack.Screen
        name="index"
        options={{ title: number === undefined ? 'New item' : `Edit #${number}` }}
      />
    </Stack>
  )
}
