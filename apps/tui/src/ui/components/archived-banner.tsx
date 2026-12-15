import React from 'react'

import { useClickRegion } from '../hooks/use-click-region'
import { theme } from '../theme'

const MESSAGE = 'This session is archived.'

const SANDBOX_GONE = 'Its sandbox is gone, so the next message starts a fresh one.'

const ACTION = 'Unarchive'

export function ArchivedBanner(props: {
  width: number
  busy: boolean
  sandboxRemoved?: boolean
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
        {props.sandboxRemoved === true ? `${MESSAGE} ${SANDBOX_GONE}` : MESSAGE}
      </text>
      <box flexShrink={0} {...region.handlers}>
        <text fg={props.busy ? theme.dim : theme.body} bg={region.wash.bg ?? theme.panelBg}>
          {` ${ACTION}`}
        </text>
      </box>
    </box>
  )
}
