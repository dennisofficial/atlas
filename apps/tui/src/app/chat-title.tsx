import React from 'react'

import { Spans } from '../ui/components/spans'
import { theme } from '../ui/theme'
import { EPodWake, type PodWake } from './use-session-wake'

export function ChatTitle(props: {
  name: string
  railed: boolean
  working: boolean
  wake: PodWake
}): React.ReactNode {
  return (
    <box flexShrink={0} paddingLeft={2} paddingRight={2}>
      <text>
        <Spans
          spans={[
            { text: props.name, fg: theme.body },
            { text: '   esc back', fg: theme.hint },
            ...(props.railed ? [{ text: '   ctrl+↑↓ your messages', fg: theme.hint }] : []),
            ...(props.working ? [{ text: '   esc stop', fg: theme.hint }] : []),
            ...(props.wake.state === EPodWake.Asleep
              ? []
              : [{ text: '   r wake', fg: theme.hint }]),
          ]}
        />
      </text>
    </box>
  )
}
