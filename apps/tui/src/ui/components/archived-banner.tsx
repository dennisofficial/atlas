import React from 'react'

import { useClickRegion } from '../hooks/use-click-region'
import { theme } from '../theme'

const MESSAGE = 'This session is archived.'

const ACTION = 'Unarchive'

export function ArchivedBanner(props: {
  width: number
  busy: boolean
  onUnarchive: () => void
}): React.ReactNode {
  const region = useClickRegion(props.busy ? undefined : props.onUnarchive)

  return (
    <box
      flexDirection="row"
      flexShrink={0}
      width={props.width}
      paddingLeft={2}
      paddingRight={2}
      backgroundColor={theme.panelBg}
    >
      <text flexShrink={0} fg={theme.meta}>
        {MESSAGE}
      </text>
      <box flexShrink={0} {...region.handlers}>
        <text fg={props.busy ? theme.dim : theme.body} bg={region.wash.bg ?? theme.panelBg}>
          {` ${ACTION}`}
        </text>
      </box>
    </box>
  )
}
