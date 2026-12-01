import { useIsDark, useTheme } from '@dltech/atlas-ui-native'
import { Button, HStack, Host, Image, Menu, Section, Text } from '@expo/ui/swift-ui'
import {
  accessibilityLabel,
  buttonStyle,
  disabled,
  font,
  foregroundStyle,
  menuIndicator,
} from '@expo/ui/swift-ui/modifiers'

import { EPodSizeTrigger, type TPodSizeMenuProps } from './pod-size-menu-props'

const CHIP_SPACING = 4
const CHEVRON_SIZE = 11
const DISK_ICON_SIZE = 12

export const PodSizeMenu = ({
  menu,
  trigger,
  label,
  disabled: menuDisabled,
  onShape,
  onGrow,
}: TPodSizeMenuProps) => {
  const theme = useTheme()
  const dark = useIsDark()
  const triggerLabel =
    trigger === EPodSizeTrigger.Chip ? (
      <HStack spacing={CHIP_SPACING}>
        <Text modifiers={[font({ size: 12 }), foregroundStyle(theme.mutedForeground)]}>
          {label}
        </Text>
        <Image systemName="chevron.down" size={CHEVRON_SIZE} color={theme.mutedForeground} />
      </HStack>
    ) : (
      <Image
        systemName="chevron.up.chevron.down"
        size={DISK_ICON_SIZE}
        color={theme.mutedForeground}
      />
    )
  return (
    <Host colorScheme={dark ? 'dark' : 'light'} matchContents alignment="trailing">
      <Menu
        label={triggerLabel}
        modifiers={[
          accessibilityLabel(
            trigger === EPodSizeTrigger.Chip ? `Pod size, ${label}` : 'Change disk size',
          ),
          buttonStyle('plain'),
          menuIndicator('hidden'),
          disabled(menuDisabled),
        ]}
      >
        <Section title="Size">
          {menu.shapes.map((option) => (
            <Button
              key={option.key}
              label={option.label}
              systemImage={option.checked ? 'checkmark' : undefined}
              modifiers={[disabled(option.disabled)]}
              onPress={() => {
                if (!option.checked) onShape(option.shape)
              }}
            />
          ))}
        </Section>
        {menu.disks.length === 0 ? null : (
          <Section title="Disk">
            {menu.disks.map((option) => (
              <Button
                key={option.key}
                label={option.label}
                systemImage={option.checked ? 'checkmark' : undefined}
                modifiers={[disabled(option.disabled)]}
                onPress={() => {
                  if (!option.checked) onGrow(option.diskGb)
                }}
              />
            ))}
          </Section>
        )}
      </Menu>
    </Host>
  )
}
