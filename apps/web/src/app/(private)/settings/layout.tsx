import { ESettingsScopeKind } from '@dltech/atlas-client/settings'
import type { ReactNode } from 'react'

import { SettingsShell } from '@/features/settings/settings-shell'

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return <SettingsShell scope={{ kind: ESettingsScopeKind.Personal }}>{children}</SettingsShell>
}
