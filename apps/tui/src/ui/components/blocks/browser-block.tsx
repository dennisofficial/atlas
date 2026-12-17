import React from 'react'

import {
  EToolClass,
  type BrowserActionRow,
  type BrowserGroup,
} from '@dltech/atlas-client/transcript'

import { useClickRegion } from '../../hooks/use-click-region'
import { useHighWater } from '../../hooks/use-high-water'
import { glyph } from '../../glyphs'
import { theme } from '../../theme'
import { markPaint, type EMark } from '../../tool-marks'
import { SpinnerGlyph } from '../shimmer-line'
import { moreKey } from './tool-run-expansion'

const GAP = 2

const HANG = '  '

enum EActionState {
  Done = 'done',
  Running = 'running',
  Pending = 'pending',
  Stopped = 'stopped',
  Failed = 'failed',
}

const actionStateOf = (args: { action: BrowserActionRow; active: boolean }): EActionState => {
  const { action, active } = args
  if (action.failed) return EActionState.Failed
  if (action.running) return EActionState.Running
  if (action.pending === true) return active ? EActionState.Pending : EActionState.Stopped
  return EActionState.Done
}

function ActionGutter(props: { action: BrowserActionRow; active: boolean }) {
  const state = actionStateOf({ action: props.action, active: props.active })
  if (state === EActionState.Running) return <SpinnerGlyph fg={theme.rule} />
  if (state === EActionState.Failed) return <span fg={theme.error}>{glyph.failed}</span>
  if (state === EActionState.Pending) return <span fg={theme.dim}>{glyph.available}</span>
  if (state === EActionState.Stopped) return <span fg={theme.dim}>–</span>
  return <span fg={theme.rule}>{glyph.passed}</span>
}

const labelColourOf = (args: { action: BrowserActionRow; active: boolean }): string => {
  const state = actionStateOf(args)
  if (state === EActionState.Failed) return theme.error
  if (state === EActionState.Stopped) return theme.dim
  return theme.meta
}

export function BrowserBlock(props: {
  group: BrowserGroup
  inner: number
  mark: EMark
  opensCluster: boolean
  opened: ReadonlySet<string>
  onToggle: (key: string) => void
  active: boolean
  trailing: boolean
}): React.ReactNode {
  const { group } = props
  const autoOpen = group.running || (props.active && props.trailing)
  const key = autoOpen ? moreKey(group.key) : group.key
  const expanded = autoOpen !== props.opened.has(key)
  const region = useClickRegion(() => props.onToggle(key))
  const rows = 1 + (expanded ? group.actions.length : 0)
  const reserved = useHighWater({ rows, live: group.running })
  const paint = markPaint({
    style: props.mark,
    klass: EToolClass.External,
    ok: !group.failed,
    opensCluster: props.opensCluster,
    ...(group.running ? { spinner: ' ' } : {}),
  })
  const last = group.actions.at(-1)
  const note = last?.label ?? ''
  const room = Math.max(8, props.inner - 2 - GAP - note.length)
  const title =
    group.title.length > room ? `${group.title.slice(0, Math.max(1, room - 1))}…` : group.title
  const pad = ' '.repeat(Math.max(0, room - title.length))

  return (
    <box flexDirection="column" marginBottom={1} width={props.inner} flexShrink={0}>
      <text wrapMode="none" width={props.inner} flexShrink={0} {...region.handlers}>
        {group.running ? (
          <>
            <SpinnerGlyph fg={paint.fg} />{' '}
          </>
        ) : (
          <span fg={paint.fg} {...region.wash}>
            {paint.glyph}
          </span>
        )}
        <span fg={paint.text} {...region.wash}>{`${title}${pad}`}</span>
        <span fg={region.hovered ? theme.hover : theme.rule} {...region.wash}>
          {`${' '.repeat(GAP)}${note}`}
        </span>
      </text>
      {expanded
        ? group.actions.map((action) => (
            <text key={action.callId} wrapMode="none" width={props.inner} flexShrink={0}>
              {HANG}
              <ActionGutter action={action} active={props.active} />
              <span fg={labelColourOf({ action, active: props.active })}>{` ${action.label}`}</span>
            </text>
          ))
        : null}
      {Array.from({ length: Math.max(0, reserved - rows) }, (_unused, index) => (
        <text key={`hold${index}`}> </text>
      ))}
    </box>
  )
}
