import {
  diskValueToSave,
  ESettingsScopeKind,
  ownSandboxTypeOf,
  SANDBOX_DISK_DESCRIPTION,
  SANDBOX_DISK_OPTIONS,
  SANDBOX_DISK_TITLE,
  SANDBOX_SIZE_DESCRIPTION,
  SANDBOX_SIZE_TITLE,
  SANDBOX_TYPE_DESCRIPTION,
  SANDBOX_TYPE_OPTIONS,
  SANDBOX_TYPE_TITLE,
  sandboxOfValues,
  sandboxTypeSettingValuesOf,
  savedDiskValueOf,
  savedSizeValueOf,
  sizeSettingChangesOf,
  sizeValueToSave,
} from '@dltech/atlas-client/settings'
import { DEFAULT_SANDBOX_TYPE, ESandboxType } from '@dltech/atlas-core'
import { AGENT37_SIZE_OPTIONS } from '@dltech/atlas-wire/web'

import { ChoiceSection, EChoiceControl } from '../../../settings/choice-section'
import { SandboxUsageSection } from '../../../settings/sandbox-usage-section'
import { SettingsScroll } from '../../../settings/settings-scroll'
import { useSettings } from '../../../settings/settings-provider'

export default function SandboxScreen() {
  const settings = useSettings()
  const saved = sandboxOfValues(settings.values)
  const savedType = ownSandboxTypeOf(settings.values) ?? DEFAULT_SANDBOX_TYPE
  const sizeKey = savedSizeValueOf({ value: saved.size, withAccountDefault: false })
  const diskKey = savedDiskValueOf({ diskGb: saved.diskGb, withAccountDefault: false })

  return (
    <SettingsScroll>
      <ChoiceSection
        title={SANDBOX_TYPE_TITLE}
        description={SANDBOX_TYPE_DESCRIPTION}
        kind={EChoiceControl.Segmented}
        options={SANDBOX_TYPE_OPTIONS}
        savedKey={savedType}
        inheritedKey={DEFAULT_SANDBOX_TYPE}
        onSave={(selected) =>
          settings.save(
            sandboxTypeSettingValuesOf(
              selected === ESandboxType.Performance ? ESandboxType.Performance : ESandboxType.Vm,
            ),
          )
        }
      />
      <ChoiceSection
        title={SANDBOX_SIZE_TITLE}
        description={SANDBOX_SIZE_DESCRIPTION}
        kind={EChoiceControl.Rows}
        options={AGENT37_SIZE_OPTIONS}
        savedKey={sizeKey}
        inheritedKey={sizeKey}
        onSave={(selected) =>
          settings.save(
            sizeSettingChangesOf(
              sizeValueToSave({ selected: selected ?? sizeKey, withAccountDefault: false }),
            ),
          )
        }
      />
      <ChoiceSection
        title={SANDBOX_DISK_TITLE}
        description={SANDBOX_DISK_DESCRIPTION}
        kind={EChoiceControl.Segmented}
        options={SANDBOX_DISK_OPTIONS}
        savedKey={diskKey}
        inheritedKey={diskKey}
        onSave={(selected) =>
          settings.save({
            'sandbox.diskGb': diskValueToSave({
              selected: selected ?? diskKey,
              withAccountDefault: false,
            }),
          })
        }
      />
      <SandboxUsageSection viewer={{ kind: ESettingsScopeKind.Personal }} />
    </SettingsScroll>
  )
}
