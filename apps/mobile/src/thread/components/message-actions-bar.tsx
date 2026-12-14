import { MessageAction, MessageActions } from '@dltech/atlas-ui-native'
import {
  Check,
  Copy,
  History,
  type LucideIcon,
  ListCollapse,
  Pencil,
  Trash2,
  Volume2,
} from 'lucide-react-native'
import type { ReactNode } from 'react'

import { EMessageAction, messageActionLabelOf } from '../message-actions'
import { EReadAloudGlyph, ReadAloudGlyph } from '../speech/read-aloud-glyph'

const iconOf = ({ action, copied }: { action: EMessageAction; copied: boolean }): LucideIcon => {
  if (action === EMessageAction.Copy) return copied ? Check : Copy
  if (action === EMessageAction.ReadAloud) return Volume2
  if (action === EMessageAction.Rewind) return History
  if (action === EMessageAction.Edit) return Pencil
  if (action === EMessageAction.Remove) return Trash2
  return ListCollapse
}

const labelOf = ({ action, copied }: { action: EMessageAction; copied: boolean }): string => {
  if (action === EMessageAction.Copy && copied) return 'Copied'
  return messageActionLabelOf(action)
}

const renderIconOf = ({
  action,
  readAloud,
}: {
  action: EMessageAction
  readAloud: EReadAloudGlyph
}): ReactNode => {
  if (action !== EMessageAction.ReadAloud || readAloud === EReadAloudGlyph.Idle) return undefined
  return <ReadAloudGlyph status={readAloud} />
}

export const MessageActionsBar = ({
  actions,
  copied,
  readAloud,
  onAction,
}: {
  actions: readonly EMessageAction[]
  copied: boolean
  readAloud: EReadAloudGlyph
  onAction: (action: EMessageAction) => void
}) => (
  <MessageActions>
    {actions.map((action) => (
      <MessageAction
        key={action}
        icon={iconOf({ action, copied })}
        renderIcon={renderIconOf({ action, readAloud })}
        label={labelOf({ action, copied })}
        onPress={() => onAction(action)}
      />
    ))}
  </MessageActions>
)
