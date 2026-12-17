import React from 'react'

import { useClickRegion } from '../../hooks/use-click-region'
import { theme, TRANSCRIPT_INSET } from '../../theme'

const NARROWEST_BAND = 24

const CARET = '▴'

export function RunCollapseBlock(props: {
  width: number
  onCollapse: () => void
}): React.ReactNode {
  const inner = Math.max(NARROWEST_BAND, props.width - TRANSCRIPT_INSET)
  const region = useClickRegion(props.onCollapse)

  return (
    <box flexDirection="column" marginBottom={1} flexShrink={0} width={inner}>
      <text wrapMode="none" width={inner} flexShrink={0} {...region.handlers}>
        <span fg={region.hovered ? theme.meta : theme.hint} {...region.wash}>
          {`${CARET} Collapse run`}
        </span>
      </text>
    </box>
  )
}
