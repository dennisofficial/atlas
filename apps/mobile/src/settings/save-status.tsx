import { ETextRole, ETextTone, Text } from '@dltech/atlas-ui-native'

import { ESaveState, type IAutosaveStatus } from './autosave-run'

const TEXT_OF_STATE: Record<ESaveState, string | null> = {
  [ESaveState.Idle]: null,
  [ESaveState.Saving]: 'Saving',
  [ESaveState.Saved]: 'Saved',
  [ESaveState.Failed]: null,
}

export const SaveStatus = ({ status }: { status: IAutosaveStatus }) => {
  const failed = status.state === ESaveState.Failed
  const text = failed ? status.message : TEXT_OF_STATE[status.state]
  if (text === null) return null
  return (
    <Text
      size={ETextRole.Xs}
      tone={failed ? ETextTone.Destructive : ETextTone.Muted}
      numberOfLines={1}
      accessibilityLiveRegion="polite"
    >
      {text}
    </Text>
  )
}
