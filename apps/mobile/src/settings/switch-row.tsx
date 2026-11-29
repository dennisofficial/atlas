import { CardRow } from '@dltech/atlas-ui-native'
import { Switch } from 'react-native'

import { RowCopy } from './row-copy'

export const SwitchRow = ({
  label,
  detail,
  value,
  onValueChange,
  disabled = false,
}: {
  label: string
  detail?: string
  value: boolean
  onValueChange: (value: boolean) => void
  disabled?: boolean
}) => (
  <CardRow>
    <RowCopy label={label} detail={detail} />
    <Switch
      accessibilityLabel={label}
      value={value}
      onValueChange={onValueChange}
      disabled={disabled}
    />
  </CardRow>
)
