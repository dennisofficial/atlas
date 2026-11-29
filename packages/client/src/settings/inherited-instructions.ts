import {
  ESettingsScopeKind,
  settingsHrefAtScope,
  type ISettingsLocation,
  type TSettingsScopeRef,
} from './scope-navigation'

export type TInheritedInstruction = {
  label: string
  scope: TSettingsScopeRef
  href: string
  text: string
}

export const inheritedInstructionsOf = ({
  from,
  personal,
  group,
}: {
  from: ISettingsLocation
  personal: string
  group: { groupId: string; name: string; text: string } | null
}): TInheritedInstruction[] => {
  const layers = [
    {
      label: 'From Personal',
      to: { kind: ESettingsScopeKind.Personal } as const,
      text: personal,
    },
    ...(group === null
      ? []
      : [
          {
            label: `From ${group.name}`,
            to: { kind: ESettingsScopeKind.Group, groupId: group.groupId } as const,
            text: group.text,
          },
        ]),
  ]
  return layers
    .filter((layer) => layer.text.trim() !== '')
    .map((layer) => ({
      label: layer.label,
      scope: layer.to,
      href: settingsHrefAtScope({ from, to: layer.to }),
      text: layer.text,
    }))
}
