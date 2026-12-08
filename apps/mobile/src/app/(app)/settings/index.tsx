import { ESettingsScopeKind } from '@dltech/atlas-client/settings'
import {
  Button,
  CardRow,
  EButtonSize,
  EButtonVariant,
  ETextRole,
  ETextTone,
  Text,
} from '@dltech/atlas-ui-native'
import * as Application from 'expo-application'
import { router } from 'expo-router'
import { Alert, Platform } from 'react-native'

import { useAuth } from '../../../auth/auth-provider'
import { ScopeHub } from '../../../settings/scope-hub'
import { ActionRow, EActionTone, NavRow, Row, Section } from '../../../settings/settings-parts'
import { useUpdateInfo } from '../../../settings/use-settings'
import { openTestflight } from '../../../updates/open-testflight'
import { useTestflightBuild } from '../../../updates/use-testflight-build'

const PERSONAL_SCOPE = { kind: ESettingsScopeKind.Personal } as const

const confirmSignOut = (signOut: () => void) => {
  if (Platform.OS !== 'web') {
    Alert.alert('Sign out', 'Sign out of Atlas on this device?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: signOut },
    ])
    return
  }
  if (window.confirm('Sign out of Atlas on this device?')) signOut()
}

const PersonalFooter = () => {
  const { signOut } = useAuth()
  const update = useUpdateInfo()
  const testflight = useTestflightBuild()

  const handleOpenDictationLab = () => router.push('/dictation-lab')
  const handleOpenLayoutLab = () => router.push('/layout-lab')
  const handleOpenTestflight = () => void openTestflight().catch(() => undefined)
  const handleSignOut = () => confirmSignOut(() => void signOut())

  return (
    <>
      <Section title="Updates">
        <Row label="Channel" value={update.channel || 'unavailable'} mono />
        <Row label="Update" value={update.updateId} mono />
        <Row label="Runtime version" value={update.runtimeVersion || 'unavailable'} mono />
        <Row label="Build" value={Application.nativeBuildVersion ?? 'unavailable'} mono />
        {testflight.behind ? (
          <ActionRow label="Update in TestFlight" onPress={handleOpenTestflight} />
        ) : null}
        <CardRow>
          <Text size={ETextRole.Sm} tone={ETextTone.Muted}>
            {update.status}
          </Text>
          <Button
            label="Check for updates"
            variant={EButtonVariant.Outline}
            size={EButtonSize.Sm}
            disabled={!update.enabled}
            loading={update.checking}
            onPress={() => void update.check()}
          />
        </CardRow>
      </Section>
      <Section title="Labs">
        <NavRow label="Dictation lab" onPress={handleOpenDictationLab} />
        <NavRow label="Layout lab" onPress={handleOpenLayoutLab} />
      </Section>
      <Section>
        <ActionRow label="Sign out" tone={EActionTone.Destructive} onPress={handleSignOut} />
      </Section>
    </>
  )
}

export default function SettingsScreen() {
  return <ScopeHub scope={PERSONAL_SCOPE} footer={<PersonalFooter />} />
}
