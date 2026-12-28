import React from 'react'

import { settled } from '../../../store'
import {
  cloudMeasureOf,
  cloudSentenceOf,
  cloudTextOf,
  EDetail,
  EToolClass,
  type Read,
  type Segment,
} from '@dltech/atlas-client/transcript'
import { useClickRegion } from '../../hooks/use-click-region'
import { tailOfPath } from '../../paths'
import { theme } from '../../theme'
import { markPaint, type EMark } from '../../tool-marks'
import { SpinnerGlyph } from '../shimmer-line'
import { ElapsedNote, elapsedCellsOf } from './tool-elapsed'
import { Attachments } from './tool-run-attachments'
import { sentenceKey } from './tool-run-expansion'
import { detailExpanded, GAP, Row, RunDetail, STREAM_TAIL, Streaming } from './tool-run-rows'

const RUNNING = ' '
const WAITING_GLYPH = '○'

function OpenGlyph(props: { waiting: boolean; fg: string }): React.ReactNode {
  return (
    <>
      {props.waiting ? (
        <span fg={props.fg}>{WAITING_GLYPH}</span>
      ) : (
        <SpinnerGlyph fg={props.fg} />
      )}{' '}
    </>
  )
}

export const SentenceBlock = React.memo(function SentenceBlock(props: {
  reads: readonly Read[]
  inner: number
  cwd: string
  mark: EMark
  opensCluster: boolean
  blockKey: string
  opened: ReadonlySet<string>
  onToggle: (key: string) => void
}): React.ReactNode {
  const unsettled = props.reads.filter((read) => !settled(read.call))
  const running = unsettled.find((read) => read.call.waiting !== true) ?? unsettled[0]
  const waiting = running?.call.waiting === true
  const serverTask = running?.view.serverTask === true
  const done = props.reads.filter((read) => settled(read.call))
  const open = props.opened.has(props.blockKey)
  const region = useClickRegion(
    running === undefined && done.length > 0 ? () => props.onToggle(props.blockKey) : undefined,
  )
  const paint = markPaint({
    style: props.mark,
    klass: EToolClass.Gathered,
    ok: true,
    opensCluster: props.opensCluster,
    ...(running === undefined ? {} : { spinner: RUNNING }),
  })

  return (
    <box flexDirection="column" marginBottom={1} width={props.inner} flexShrink={0}>
      <text wrapMode="none" width={props.inner} flexShrink={0} {...region.handlers}>
        {running === undefined ? (
          <span fg={paint.fg} {...region.wash}>
            {paint.glyph}
          </span>
        ) : (
          <OpenGlyph waiting={waiting} fg={paint.fg} />
        )}
        <span fg={paint.text} {...region.wash}>
          {done.length === 0
            ? waiting
              ? 'Waiting…'
              : 'Working…'
            : cloudSentenceOf(done.map((read) => read.view))}
        </span>
        <span fg={theme.rule} {...region.wash}>
          {cloudMeasureOf(done.map((read) => read.view))}
        </span>
        {running === undefined ? null : (
          <ElapsedNote
            call={running.call}
            separator="   "
            fg={theme.rule}
            wash={region.wash}
            serverTask={serverTask}
          />
        )}
      </text>

      {running === undefined ? null : <Streaming call={running.call} inner={props.inner} />}

      {running === undefined && open
        ? done.map((read) => (
            <Row
              key={read.call.callId}
              read={read}
              inner={props.inner}
              cwd={read.call.cwd || props.cwd}
              only={done.length === 1}
              opened={props.opened}
              onToggle={props.onToggle}
            />
          ))
        : null}
    </box>
  )
})

export const AloneBlock = React.memo(function AloneBlock(props: {
  read: Read
  repeats: number
  inner: number
  cwd: string
  mark: EMark
  opensCluster: boolean
  opened: ReadonlySet<string>
  onToggle: (key: string) => void
}): React.ReactNode {
  const { call, reading, view } = props.read
  const cwd = call.cwd || props.cwd
  const region = useClickRegion(() => props.onToggle(call.callId))
  const running = !settled(call)
  const serverTask = view.serverTask === true
  const standing = cloudTextOf(view).alone ?? cloudTextOf(view).line
  const said = props.repeats > 1 ? `${standing} × ${props.repeats}` : standing
  const paint = markPaint({
    style: props.mark,
    klass: reading.klass,
    ok: !reading.failed,
    opensCluster: props.opensCluster,
    ...(running ? { spinner: RUNNING } : {}),
  })
  const separator = reading.note === '' ? '' : '   '
  const room = Math.max(
    8,
    props.inner - 2 - reading.note.length - elapsedCellsOf({ call, separator, serverTask }) - GAP,
  )
  const label = tailOfPath({ path: said, cells: room })
  const pad = ' '.repeat(Math.max(0, room - [...label].length))
  const opened = props.opened.has(call.callId)
  const dictatingFile = running && view.detail.kind === EDetail.Created
  const dictating = (dictatingFile && opened) || (running && view.detail.kind === EDetail.Terminal)

  return (
    <box flexDirection="column" marginBottom={1} width={props.inner} flexShrink={0}>
      <text wrapMode="none" width={props.inner} flexShrink={0} {...region.handlers}>
        {running ? (
          <OpenGlyph waiting={call.waiting === true} fg={paint.fg} />
        ) : (
          <span fg={paint.fg} {...region.wash}>
            {paint.glyph}
          </span>
        )}
        <span fg={paint.text} {...region.wash}>{`${label}${pad}`}</span>
        <span fg={paint.note} {...region.wash}>{`${' '.repeat(GAP)}${reading.note}`}</span>
        <ElapsedNote
          call={call}
          separator={separator}
          fg={theme.rule}
          wash={region.wash}
          serverTask={serverTask}
        />
      </text>
      {running && !dictating && !dictatingFile ? (
        <Streaming call={call} inner={props.inner} />
      ) : null}
      {running ? null : (
        <Attachments
          calls={[call]}
          inner={props.inner}
          cwd={cwd}
          opened={props.opened}
          onToggle={props.onToggle}
        />
      )}
      {dictating || (!running && opened) ? (
        <RunDetail
          view={view}
          call={call}
          inner={props.inner}
          cwd={cwd}
          expanded={detailExpanded({ read: props.read, opened: props.opened })}
          onToggle={props.onToggle}
        />
      ) : null}
    </box>
  )
})

const attachedRows = (calls: readonly { attachments: readonly unknown[] }[]): number =>
  calls.reduce((total, call) => total + call.attachments.length, 0)

export const rowsOf = (segment: Segment, opened: ReadonlySet<string>): number => {
  if (segment.kind === 'merged') return 2 + attachedRows(segment.reads.map((read) => read.call))
  if (segment.kind === 'alone') {
    const extra = attachedRows([segment.read.call])
    if (settled(segment.read.call)) return 2 + extra
    return segment.read.view.detail.kind === EDetail.Created ? 2 : 2 + STREAM_TAIL
  }
  if (segment.reads.some((read) => !settled(read.call))) return 2 + STREAM_TAIL
  const listed = segment.reads.length + attachedRows(segment.reads.map((read) => read.call))
  return 2 + (opened.has(sentenceKey(segment.key)) ? listed : 0)
}
