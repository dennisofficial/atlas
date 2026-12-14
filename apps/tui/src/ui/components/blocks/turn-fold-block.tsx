import React from 'react'

import type { FilesChanged } from '@dltech/atlas-client/transcript'

import { useClickRegion } from '../../hooks/use-click-region'
import { theme, TRANSCRIPT_INSET } from '../../theme'

const NARROWEST_BAND = 24

const CLOSED = '▸'

const OPENED = '▾'

const MINUS = '\u2212'

const filesTextOf = (files: FilesChanged): string =>
  files.count === 1 ? '1 file' : `${files.count} files`

export function TurnFoldBlock(props: {
  label: string
  files: FilesChanged | null
  open: boolean
  width: number
  onToggle: () => void
}): React.ReactNode {
  const inner = Math.max(NARROWEST_BAND, props.width - TRANSCRIPT_INSET)
  const region = useClickRegion(props.onToggle)
  const lead = props.open ? OPENED : CLOSED

  return (
    <box flexDirection="column" marginBottom={1} flexShrink={0} width={inner}>
      <text wrapMode="none" width={inner} flexShrink={0} {...region.handlers}>
        <span fg={region.hovered ? theme.meta : theme.hint} {...region.wash}>
          {`${lead} ${props.label}`}
        </span>
        {props.files === null ? null : (
          <>
            <span fg={theme.hint} {...region.wash}>
              {`   ${filesTextOf(props.files)}`}
            </span>
            <span fg={theme.ok} {...region.wash}>
              {` +${props.files.added}`}
            </span>
            <span fg={theme.error} {...region.wash}>
              {` ${MINUS}${props.files.removed}`}
            </span>
          </>
        )}
      </text>
    </box>
  )
}
