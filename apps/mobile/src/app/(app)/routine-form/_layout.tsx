import { useTheme } from '@dltech/atlas-ui-native'
import { Stack, useGlobalSearchParams } from 'expo-router'
import { useState } from 'react'

import { ContentSideInsetLayout } from '../../../layout/side-inset-frame'
import { useContentWidth } from '../../../layout/use-content-width'
import { barHeaderOptionsOf, usesGlassHeader } from '../../../navigation/glass-header'
import { pushedHeaderOptionsOf } from '../../../navigation/header-options'
import { RoutineFormProvider } from '../../../routines/form/routine-form-provider'

export default function RoutineFormLayout() {
  const theme = useTheme()
  const barWidth = useContentWidth()
  const params = useGlobalSearchParams<{ routineId?: string }>()
  const [routineId] = useState(() => params.routineId ?? null)
  return (
    <RoutineFormProvider routineId={routineId}>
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
          options={{ title: routineId === null ? 'New routine' : 'Edit routine' }}
        />
        <Stack.Screen
          name="timezone"
          options={pushedHeaderOptionsOf({ title: 'Time zone', barWidth })}
        />
      </Stack>
    </RoutineFormProvider>
  )
}
