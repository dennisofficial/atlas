import React from 'react'

import { theme } from '../ui/theme'
import { REPLACE_POD_KEYS, REPLACE_POD_PROMPT } from './use-replace-pod'

export function ReplacePodConfirm(props: { width: number }): React.ReactNode {
  return (
    <box flexDirection="column" flexShrink={0} paddingLeft={2} paddingRight={2} width={props.width}>
      <text wrapMode="word">
        <span fg={theme.bright}>{REPLACE_POD_PROMPT}</span>
      </text>
      <text wrapMode="none">
        <span fg={theme.hint}>{REPLACE_POD_KEYS}</span>
      </text>
    </box>
  )
}
