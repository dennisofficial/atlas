import { SettingsRedirect } from '@/features/settings/settings-redirect'
import { ESettingsPage } from '@/features/settings/settings-nav'

export default function Page() {
  return <SettingsRedirect to={ESettingsPage.Behaviour} />
}
