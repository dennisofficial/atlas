import { CardRow, useIsDark } from '@dltech/atlas-ui-native'
import { Button, Host, Menu } from '@expo/ui/swift-ui'
import { buttonStyle, menuIndicator } from '@expo/ui/swift-ui/modifiers'
import type { IChoiceRowProps } from './choice-row-props'
import { RowCopy } from './row-copy'

export const ChoiceRow = <T,>({ label, detail, value, options, onChange }: IChoiceRowProps<T>) => {
  const dark = useIsDark()
  const current = options.find((option) => option.value === value)

  return (
    <CardRow>
      <RowCopy label={label} detail={detail} />
      <Host colorScheme={dark ? 'dark' : 'light'} matchContents alignment="trailing">
        <Menu
          label={current?.label ?? 'None'}
          modifiers={[buttonStyle('plain'), menuIndicator('hidden')]}
        >
          {options.map((option) => (
            <Button
              key={option.label}
              label={option.label}
              onPress={() => onChange(option.value)}
            />
          ))}
        </Menu>
      </Host>
    </CardRow>
  )
}
