import { Button, EButtonSize, EButtonVariant, useTheme } from '@dltech/atlas-ui-native'
import { router, Stack, usePathname } from 'expo-router'

import { useAuth } from '../../auth/auth-provider'
import { layoutLabHeaderOptionsOf } from '../../labs/layout/layout-lab-header'
import { SideInsetLayout, WindowInsetsProvider } from '../../layout/side-inset-frame'
import { PostureProvider } from '../../layout/use-posture'
import { useContentWidth } from '../../layout/use-content-width'
import { barHeaderOptionsOf, usesGlassHeader } from '../../navigation/glass-header'
import { pushedHeaderOptionsOf } from '../../navigation/header-options'
import { InAppNoticesProvider } from '../../notifications/in-app-notices-provider'
import { SessionArrival } from '../../sessions/session-arrival'
import { SessionsDrawerProvider } from '../../sessions/sessions-drawer-state'
import { ScopeDirectoryProvider } from '../../settings/scope-directory-provider'
import { SETTINGS_STACK_SCREENS } from '../../settings/settings-routes'
import { sessionIdOfPathname } from '../../thread/session/presence-state'
import { usePresenceReport } from '../../thread/session/use-presence-report'

const CancelButton = () => (
  <Button
    label="Cancel"
    variant={EButtonVariant.Ghost}
    size={EButtonSize.Sm}
    onPress={() => router.back()}
  />
)

const AppStack = () => {
  const theme = useTheme()
  const barWidth = useContentWidth()
  const pushedHeaderOptions = {
    headerBackButtonDisplayMode: 'minimal' as const,
    ...barHeaderOptionsOf({
      glass: usesGlassHeader(),
      background: theme.background,
      foreground: theme.foreground,
    }),
  }
  return (
    <Stack
      screenOptions={{ contentStyle: { backgroundColor: theme.background } }}
      screenLayout={SideInsetLayout}
    >
      <Stack.Screen name="index" options={{ headerShown: false, animation: 'none' }} />
      <Stack.Screen name="(tabs)" options={{ headerShown: false, animation: 'none' }} />
      <Stack.Screen
        name="new"
        options={{
          title: 'New session',
          presentation: 'modal',
          headerLeft: () => <CancelButton />,
          ...barHeaderOptionsOf({
            glass: usesGlassHeader(),
            background: theme.background,
            foreground: theme.foreground,
          }),
        }}
      />
      <Stack.Screen name="new-project" options={{ presentation: 'modal', headerShown: false }} />
      <Stack.Screen name="routine-form" options={{ presentation: 'modal', headerShown: false }} />
      <Stack.Screen name="backlog-form" options={{ presentation: 'modal', headerShown: false }} />
      <Stack.Screen
        name="backlog-reorder"
        options={{
          title: 'Reorder backlog',
          presentation: 'modal',
          ...barHeaderOptionsOf({
            glass: usesGlassHeader(),
            background: theme.background,
            foreground: theme.foreground,
          }),
        }}
      />
      <Stack.Screen
        name="factory-settings"
        options={{
          title: 'Factory settings',
          presentation: 'modal',
          ...barHeaderOptionsOf({
            glass: usesGlassHeader(),
            background: theme.background,
            foreground: theme.foreground,
          }),
        }}
      />
      <Stack.Screen
        name="factory-job-form"
        options={{
          title: 'Job',
          presentation: 'modal',
          ...barHeaderOptionsOf({
            glass: usesGlassHeader(),
            background: theme.background,
            foreground: theme.foreground,
          }),
        }}
      />
      <Stack.Screen
        name="backlog/[projectId]/index"
        options={{
          ...pushedHeaderOptions,
          ...pushedHeaderOptionsOf({ title: 'Backlog', barWidth, buttons: 3 }),
        }}
      />
      <Stack.Screen
        name="backlog/[projectId]/[number]"
        options={{
          ...pushedHeaderOptions,
          ...pushedHeaderOptionsOf({ title: 'Backlog item', barWidth, buttons: 2 }),
        }}
      />
      <Stack.Screen
        name="decisions"
        options={{
          ...pushedHeaderOptions,
          ...pushedHeaderOptionsOf({ title: 'Decisions', barWidth }),
        }}
      />
      <Stack.Screen
        name="reorder-projects"
        options={{
          title: 'Reorder projects',
          presentation: 'modal',
          ...barHeaderOptionsOf({
            glass: usesGlassHeader(),
            background: theme.background,
            foreground: theme.foreground,
          }),
        }}
      />
      <Stack.Screen
        name="model"
        options={{
          presentation: 'formSheet',
          headerShown: false,
          sheetAllowedDetents: [0.55, 1],
          sheetExpandsWhenScrolledToEdge: false,
          sheetGrabberVisible: true,
          contentStyle: { backgroundColor: usesGlassHeader() ? 'transparent' : theme.background },
        }}
      />
      <Stack.Screen
        name="session-info/[id]"
        options={{
          presentation: 'formSheet',
          sheetAllowedDetents: [0.55, 1],
          sheetGrabberVisible: true,
          ...pushedHeaderOptions,
          ...pushedHeaderOptionsOf({ title: 'Details', barWidth }),
        }}
      />
      <Stack.Screen
        name="agents/[agentId]"
        options={{
          ...pushedHeaderOptions,
          ...pushedHeaderOptionsOf({ title: 'Sub-agent', barWidth }),
        }}
      />
      <Stack.Screen
        name="archived/index"
        options={{
          ...pushedHeaderOptions,
          ...pushedHeaderOptionsOf({ title: 'Archived', barWidth, buttons: 2 }),
        }}
      />
      <Stack.Screen
        name="session-file"
        options={{
          ...pushedHeaderOptions,
          ...pushedHeaderOptionsOf({ title: 'File', barWidth }),
        }}
      />
      <Stack.Screen
        name="diagram"
        options={{
          title: 'Diagram',
          presentation: 'fullScreenModal',
          ...pushedHeaderOptions,
          ...barHeaderOptionsOf({
            glass: false,
            background: theme.background,
            foreground: theme.foreground,
          }),
        }}
      />
      <Stack.Screen
        name="photo"
        options={{ presentation: 'fullScreenModal', headerShown: false }}
      />
      <Stack.Screen
        name="dictation-lab"
        options={{
          ...pushedHeaderOptions,
          ...pushedHeaderOptionsOf({ title: 'Dictation lab', barWidth }),
        }}
      />
      <Stack.Screen
        name="layout-lab"
        options={{
          ...pushedHeaderOptions,
          ...layoutLabHeaderOptionsOf({ barWidth }),
        }}
      />
      {SETTINGS_STACK_SCREENS.map((screen) => (
        <Stack.Screen
          key={screen.name}
          name={screen.name}
          options={{
            ...(screen.sheet === undefined
              ? {}
              : {
                  presentation: 'formSheet' as const,
                  sheetAllowedDetents: screen.sheet.detents,
                  sheetGrabberVisible: true,
                }),
            ...pushedHeaderOptions,
            ...pushedHeaderOptionsOf({
              title: screen.title,
              barWidth,
              buttons: screen.titleButtons,
            }),
            ...(screen.presentation === undefined ? {} : { presentation: screen.presentation }),
          }}
        />
      ))}
    </Stack>
  )
}

export default function AppLayout() {
  const pathname = usePathname()
  const { api } = useAuth()
  usePresenceReport({ api, sessionId: sessionIdOfPathname(pathname) })
  return (
    <PostureProvider>
      <SessionsDrawerProvider>
        <SessionArrival />
        <InAppNoticesProvider>
          <WindowInsetsProvider>
            <ScopeDirectoryProvider>
              <AppStack />
            </ScopeDirectoryProvider>
          </WindowInsetsProvider>
        </InAppNoticesProvider>
      </SessionsDrawerProvider>
    </PostureProvider>
  )
}
