import { useTheme } from '@dltech/atlas-ui-native'
import { Stack } from 'expo-router'

import { ContentSideInsetLayout } from '../../../layout/side-inset-frame'
import { useContentWidth } from '../../../layout/use-content-width'
import { barHeaderOptionsOf, usesGlassHeader } from '../../../navigation/glass-header'
import { pushedHeaderOptionsOf } from '../../../navigation/header-options'
import { NewProjectProvider } from '../../../projects/new-project-provider'

export default function NewProjectLayout() {
  const theme = useTheme()
  const barWidth = useContentWidth()
  return (
    <NewProjectProvider>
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
        <Stack.Screen name="index" options={{ title: 'New project' }} />
        <Stack.Screen
          name="repository"
          options={pushedHeaderOptionsOf({ title: 'Repository', barWidth, buttons: 2 })}
        />
        <Stack.Screen
          name="branch"
          options={pushedHeaderOptionsOf({ title: 'Branch', barWidth })}
        />
        <Stack.Screen
          name="secret"
          options={pushedHeaderOptionsOf({ title: 'Value', barWidth, buttons: 2 })}
        />
        <Stack.Screen
          name="paste-env"
          options={pushedHeaderOptionsOf({ title: 'Paste .env', barWidth, buttons: 2 })}
        />
      </Stack>
    </NewProjectProvider>
  )
}
