import { CardRow, useIsDark } from '@dltech/atlas-ui-native'
import { Host, Picker, Text } from '@expo/ui/swift-ui'
import { pickerStyle, tag } from '@expo/ui/swift-ui/modifiers'
import { StyleSheet } from 'react-native'

import type { ISegmentedChoiceProps } from './segmented-choice-props'

export const SegmentedChoice = ({ label, value, options, onChange }: ISegmentedChoiceProps) => {
  const dark = useIsDark()
  return (
    <CardRow>
      <Host
        colorScheme={dark ? 'dark' : 'light'}
        matchContents={{ vertical: true }}
        style={styles.host}
      >
        <Picker
          label={label}
          selection={value}
          modifiers={[pickerStyle('segmented')]}
          onSelectionChange={onChange}
        >
          {options.map((option) => (
            <Text key={option.value} modifiers={[tag(option.value)]}>
              {option.label}
            </Text>
          ))}
        </Picker>
      </Host>
    </CardRow>
  )
}

const styles = StyleSheet.create({
  host: {
    flex: 1,
  },
})
