import { SettingsSection } from '../../settings-layout'
import { ERowControl, SettingsRowSkeleton } from '../../skeletons/primitives'

export function ClassifierSkeleton() {
  return (
    <SettingsSection title="Model">
      <SettingsRowSkeleton control={ERowControl.Buttons} lines={2} />
    </SettingsSection>
  )
}
