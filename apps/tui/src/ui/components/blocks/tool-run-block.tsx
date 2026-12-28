import React, { useMemo } from 'react'

import { settled, type ToolRun } from '../../../store'
import { browserSegmentsOf, segmentsOf } from '@dltech/atlas-client/transcript'
import { useHighWater } from '../../hooks/use-high-water'
import { TRANSCRIPT_INSET } from '../../theme'
import { SHIPPED_MARK, type EMark } from '../../tool-marks'
import { BrowserBlock } from './browser-block'
import { AloneBlock, rowsOf, SentenceBlock } from './tool-run-entries'
import { sentenceKey } from './tool-run-expansion'
import { MergedBlock } from './tool-run-merged'

const NARROWEST_BAND = 24

const NOTHING_OPEN: ReadonlySet<string> = new Set()

const ignore = (): void => undefined

export function ToolRunBlock(props: {
  run: ToolRun
  width: number
  cwd: string
  mark?: EMark
  /**
   * Whether the entry above this one was also a tool run. When it was, this block continues a cluster
   * rather than opening one, and its first row keeps its glyph to itself.
   */
  continues?: boolean
  opened?: ReadonlySet<string>
  onToggle?: (key: string) => void
  active?: boolean
  trailing?: boolean
  openTaskCallIds?: ReadonlySet<string>
}): React.ReactNode {
  const { calls } = props.run
  const live = calls.some((call) => !settled(call))
  const opened = props.opened ?? NOTHING_OPEN
  const onToggle = props.onToggle ?? ignore
  const inner = Math.max(NARROWEST_BAND, props.width - TRANSCRIPT_INSET)
  const parts = useMemo(
    () =>
      browserSegmentsOf(calls, { active: props.active ?? true }).map((segment) =>
        segment.kind === 'browser'
          ? { kind: 'browser' as const, key: segment.key, group: segment.group }
          : {
              kind: 'calls' as const,
              key: segment.key,
              segments: segmentsOf({
                calls: segment.calls,
                cwd: props.cwd,
                ...(props.openTaskCallIds === undefined
                  ? {}
                  : { openTaskCallIds: props.openTaskCallIds }),
              }),
            },
      ),
    [calls, props.cwd, props.active],
  )
  const rows = parts.reduce((total, part) => {
    if (part.kind === 'browser')
      return total + 1 + (part.group.running ? part.group.actions.length : 0)
    return total + part.segments.reduce((count, segment) => count + rowsOf(segment, opened), 0)
  }, 0)
  const reserved = useHighWater({ rows, live })
  const mark = props.mark ?? SHIPPED_MARK

  return (
    <>
      {parts.map((part, partIndex) => {
        const opensCluster = partIndex === 0 && props.continues !== true
        if (part.kind === 'browser') {
          return (
            <BrowserBlock
              key={part.key}
              group={part.group}
              inner={inner}
              mark={mark}
              opensCluster={opensCluster}
              opened={opened}
              onToggle={onToggle}
              active={props.active ?? true}
              trailing={props.trailing === true && partIndex === parts.length - 1}
            />
          )
        }
        return part.segments.map((segment, index) => {
          if (segment.kind === 'sentence') {
            return (
              <SentenceBlock
                key={segment.key}
                reads={segment.reads}
                inner={inner}
                cwd={props.cwd}
                mark={mark}
                opensCluster={index === 0 && opensCluster}
                blockKey={sentenceKey(segment.key)}
                opened={opened}
                onToggle={onToggle}
              />
            )
          }
          if (segment.kind === 'merged') {
            return (
              <MergedBlock
                key={segment.key}
                reads={segment.reads}
                inner={inner}
                cwd={props.cwd}
                mark={mark}
                opensCluster={index === 0 && opensCluster}
                opened={opened}
                onToggle={onToggle}
              />
            )
          }
          return (
            <AloneBlock
              key={segment.key}
              read={segment.read}
              repeats={segment.repeats}
              inner={inner}
              cwd={props.cwd}
              mark={mark}
              opensCluster={index === 0 && opensCluster}
              opened={opened}
              onToggle={onToggle}
            />
          )
        })
      })}
      {Array.from({ length: Math.max(0, reserved - rows) }, (_unused, index) => (
        <text key={`hold${index}`}> </text>
      ))}
    </>
  )
}
