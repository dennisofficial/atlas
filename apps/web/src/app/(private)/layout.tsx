import type { ReactNode } from 'react'

import { Toaster } from '@dltech/atlas-ui/components/sonner'

import { AnalyticsIdentity } from '@/features/auth/analytics-identity'
import { BrowserReturnReader } from '@/features/auth/browser-return'
import { InAppNotices } from '@/features/notifications/in-app-notices'
import { SessionGate } from '@/features/auth/session-gate'
import { SettingsFileIconsProvider } from '@/features/settings/file-icons-provider'
import { BrowserOpenOffScreen } from '@/features/threads/panel/preview/desktop/browser-open-off-screen'
import { PaneReports } from '@/features/threads/panel/preview/desktop/pane-reports'
import { PreviewFrameLayer } from '@/features/threads/panel/preview/preview-frame-layer'
import { KpiMarkdownProvider } from '@/features/threads/transcript/kpi-markdown-provider'
import { QueryProvider } from '@/lib/query-provider'

export default function PrivateLayout({ children }: { children: ReactNode }) {
  return (
    <QueryProvider>
      <BrowserReturnReader />
      <SettingsFileIconsProvider>
        <SessionGate>
          <KpiMarkdownProvider>
            <AnalyticsIdentity />
            {children}
            <PreviewFrameLayer />
            <PaneReports />
            <BrowserOpenOffScreen />
          </KpiMarkdownProvider>
        </SessionGate>
      </SettingsFileIconsProvider>
      <Toaster />
      <InAppNotices />
    </QueryProvider>
  )
}
