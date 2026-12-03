import { useTheme } from '@dltech/atlas-ui-native'
import { Stack } from 'expo-router'

import { ContentSideInsetLayout } from '../../../../layout/side-inset-frame'
import { useContentWidth } from '../../../../layout/use-content-width'
import { barHeaderOptionsOf, usesGlassHeader } from '../../../../navigation/glass-header'
import { tabHeaderOptionsOf } from '../../../../navigation/header-options'

const ArtifactsStack = () => {
  const theme = useTheme()
  const barWidth = useContentWidth()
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
        options={{ ...tabHeaderOptionsOf({ title: 'Artifacts', barWidth }), animation: 'none' }}
      />
      <Stack.Screen name="[subdomain]/index" options={{ animation: 'default' }} />
      <Stack.Screen name="[subdomain]/data" options={{ animation: 'default' }} />
    </Stack>
  )
}

export default function ArtifactsLayout() {
  return <ArtifactsStack />
}
