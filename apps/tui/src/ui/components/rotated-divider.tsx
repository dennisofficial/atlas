import React from 'react'

import { useClickRegion } from '../hooks/use-click-region'
import { MarkdownView } from '../markdown/markdown-view'
import { wrapWords } from '../text-flow'
import { theme, TRANSCRIPT_INSET } from '../theme'

const STUB = 4

const BODY_INDENT = 2

const BRIEF_HINT = '↵ brief'

const INSTRUCTIONS_LABEL = 'Your instructions'

export function RotatedDivider(props: {
  width: number
  text: string
  handoff: string
  instructions?: string | undefined
  expanded?: boolean
  onToggle?: () => void
}): React.ReactNode {
  const region = useClickRegion(props.onToggle)
  const opened = props.expanded === true
  const band = Math.max(1, props.width - TRANSCRIPT_INSET)
  const body = Math.max(1, band - BODY_INDENT)
  const label = opened ? ` ${props.text} ` : ` ${props.text}  ${BRIEF_HINT}`
  const total = Math.max(label.length + STUB * 2, band)
  const left = Math.max(STUB, Math.floor((total - label.length) / 2))
  const right = Math.max(STUB, total - label.length - left)

  return (
    <box flexDirection="column" marginTop={1} marginBottom={1} flexShrink={0}>
      <text wrapMode="none" width={total} flexShrink={0} {...region.handlers} {...region.wash}>
        <span fg={theme.rule}>{'─'.repeat(left)}</span>
        <span fg={region.hovered ? theme.hover : theme.meta}>{` ${props.text} `}</span>
        {opened ? null : <span fg={theme.dim}>{`  ${BRIEF_HINT}`}</span>}
        <span fg={theme.rule}>{'─'.repeat(right)}</span>
      </text>
      {opened ? (
        <box flexDirection="column" paddingLeft={BODY_INDENT} flexShrink={0}>
          {props.instructions === undefined ? null : (
            <Instructions text={props.instructions} width={body} />
          )}
          <box flexDirection="column" flexShrink={0}>
            <MarkdownView source={props.handoff} width={body} />
          </box>
        </box>
      ) : null}
    </box>
  )
}

function Instructions(props: { text: string; width: number }): React.ReactNode {
  const rows = props.text
    .trimEnd()
    .split('\n')
    .flatMap((line) => wrapWords({ text: line, width: props.width }))

  return (
    <box flexDirection="column" marginBottom={1} flexShrink={0}>
      <text wrapMode="none" width={props.width} flexShrink={0} fg={theme.dim}>
        {INSTRUCTIONS_LABEL}
      </text>
      {rows.map((row, index) => (
        <text key={index} wrapMode="none" width={props.width} flexShrink={0} fg={theme.body}>
          {row}
        </text>
      ))}
      <text wrapMode="none" width={props.width} flexShrink={0} fg={theme.rule}>
        {'─'.repeat(props.width)}
      </text>
    </box>
  )
}
