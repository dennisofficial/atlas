import React from 'react'

import {
  EEntryKind,
  type SignInEntry,
  type WorkSegmentSummary,
} from '@dltech/atlas-client/transcript'

import { EFoldRowKind, type FoldCollapseRow, type FoldRow } from '../../store/turn-folds'
import type { MountSection } from '../entry-window'
import { latestWakeOf, type PodStartSignal } from '../pod-start-signal'
import { ESpawnDisplayKind, type SpawnDisplayEntry } from './blocks/spawn-entries'
import { RunCollapseBlock } from './blocks/run-collapse-block'
import { SpawnGroupBlock } from './blocks/spawn-group-block'
import { openedInjectionsOf, type OpenedInjections } from './blocks/system-context-expansion'
import { openedSubsetOf, type OpenedSubsets } from './blocks/tool-run-expansion'
import { EntryView } from './entry-view'
import { NewDivider, UNSEEN_ANCHOR_ID } from './new-divider'
import { TurnFoldBlock } from './blocks/turn-fold-block'

export type TranscriptRow = SpawnDisplayEntry | FoldRow | FoldCollapseRow

export function mountedEntriesOf(args: {
  entries: readonly TranscriptRow[]
  sections: readonly MountSection[]
  width: number
  anchorIndex: number
  opened: ReadonlySet<string>
  openedSubsets: OpenedSubsets
  openedInjections: OpenedInjections
  onToggle: (key: string) => void
  spawnOpen: ReadonlyMap<string, boolean>
  onToggleSpawn: (key: string, open: boolean) => void
  onBeginSignIn?: (entry: SignInEntry) => void
  cwd: string
  faded: boolean
  now: number
  onOpenAgent?: ((agentId: string) => void) | undefined
  podStart?: PodStartSignal
  openTaskCallIds?: ReadonlySet<string>
  turnSummaries?: ReadonlyMap<string, WorkSegmentSummary> | undefined
}): React.ReactNode[] {
  const mounted: React.ReactNode[] = []
  const trailing = trailingIndexOf(args.entries)
  const latestWakeKey = latestWakeOf(entryStatesOf(args.entries))?.key ?? null

  args.sections.forEach((section, sectionIndex) => {
    if (section.kind === 'spacer') {
      mounted.push(<box key={`spacer:${sectionIndex}`} height={section.height} flexShrink={0} />)
      return
    }

    for (let index = section.span.start; index < section.span.end; index += 1) {
      const display = args.entries[index]
      if (display === undefined) continue

      mounted.push(
        <box
          key={display.key}
          id={display.key}
          flexDirection="column"
          opacity={args.faded ? 0.4 : 1}
        >
          {index === args.anchorIndex ? (
            <box id={UNSEEN_ANCHOR_ID} flexDirection="column">
              {index > 0 ? <NewDivider width={args.width} /> : null}
            </box>
          ) : null}
          <DisplayView
            display={display}
            previous={args.entries[index - 1]}
            width={args.width}
            anchorIndex={args.anchorIndex}
            previousIndex={index - 1}
            opened={args.opened}
            openedSubsets={args.openedSubsets}
            openedInjections={args.openedInjections}
            onToggle={args.onToggle}
            spawnOpen={args.spawnOpen}
            onToggleSpawn={args.onToggleSpawn}
            cwd={args.cwd}
            now={args.now}
            latestWakeKey={latestWakeKey}
            trailing={index === trailing}
            {...(args.onBeginSignIn === undefined ? {} : { onBeginSignIn: args.onBeginSignIn })}
            {...(args.onOpenAgent === undefined ? {} : { onOpenAgent: args.onOpenAgent })}
            {...(args.podStart === undefined ? {} : { podStart: args.podStart })}
            {...(args.openTaskCallIds === undefined
              ? {}
              : { openTaskCallIds: args.openTaskCallIds })}
            {...(args.turnSummaries === undefined ? {} : { turnSummaries: args.turnSummaries })}
          />
        </box>,
      )
    }
  })

  return mounted
}

const isThought = (display: TranscriptRow): boolean =>
  display.kind === ESpawnDisplayKind.Entry && display.entry.kind === EEntryKind.ModelThought

const trailingIndexOf = (displays: readonly TranscriptRow[]): number => {
  for (let index = displays.length - 1; index >= 0; index -= 1) {
    const display = displays[index]
    if (display === undefined || isThought(display)) continue
    if (display.kind !== ESpawnDisplayKind.Entry) return -1
    return display.entry.kind === EEntryKind.ToolsRan ? index : -1
  }
  return -1
}

const entryStatesOf = (displays: readonly TranscriptRow[]) =>
  displays.flatMap((display) => (display.kind === ESpawnDisplayKind.Entry ? [display.entry] : []))

function DisplayView(props: {
  display: TranscriptRow
  previous: TranscriptRow | undefined
  previousIndex: number
  anchorIndex: number
  width: number
  opened: ReadonlySet<string>
  openedSubsets: OpenedSubsets
  openedInjections: OpenedInjections
  onToggle: (key: string) => void
  spawnOpen: ReadonlyMap<string, boolean>
  onToggleSpawn: (key: string, open: boolean) => void
  onBeginSignIn?: (entry: SignInEntry) => void
  cwd: string
  now: number
  latestWakeKey: string | null
  onOpenAgent?: ((agentId: string) => void) | undefined
  podStart?: PodStartSignal
  openTaskCallIds?: ReadonlySet<string>
  turnSummaries?: ReadonlyMap<string, WorkSegmentSummary> | undefined
  trailing: boolean
}): React.ReactNode {
  if (props.display.kind === EFoldRowKind.Fold) {
    return (
      <TurnFoldBlock
        label={props.display.label}
        files={props.display.files}
        open={props.display.open}
        width={props.width}
        onToggle={() => props.onToggle(props.display.key)}
      />
    )
  }
  if (props.display.kind === EFoldRowKind.Collapse) {
    const foldKey = props.display.foldKey
    return <RunCollapseBlock width={props.width} onCollapse={() => props.onToggle(foldKey)} />
  }
  if (props.display.kind === ESpawnDisplayKind.Group) {
    return (
      <SpawnGroupBlock
        members={props.display.members}
        cells={props.width}
        now={props.now}
        open={props.spawnOpen.get(props.display.key)}
        onToggle={(open) => props.onToggleSpawn(props.display.key, open)}
        {...(props.onOpenAgent === undefined ? {} : { onOpen: props.onOpenAgent })}
      />
    )
  }

  const entry = props.display.entry
  return (
    <EntryView
      entry={entry}
      width={props.width}
      expanded={props.opened.has(entry.key)}
      {...(entry.kind === EEntryKind.ToolsRan
        ? {
            opened: openedSubsetOf({
              cache: props.openedSubsets,
              run: entry.run,
              opened: props.opened,
            }),
          }
        : {})}
      {...(entry.kind === EEntryKind.SystemContext
        ? {
            opened: openedInjectionsOf({
              cache: props.openedInjections,
              entry,
              opened: props.opened,
            }),
          }
        : {})}
      onToggle={props.onToggle}
      {...(props.onBeginSignIn === undefined ? {} : { onBeginSignIn: props.onBeginSignIn })}
      cwd={props.cwd}
      {...(entry.kind === EEntryKind.SandboxWake && props.podStart !== undefined
        ? { podStart: props.podStart }
        : {})}
      {...(entry.kind === EEntryKind.ToolsRan && props.openTaskCallIds !== undefined
        ? { openTaskCallIds: props.openTaskCallIds }
        : {})}
      latestWake={entry.kind === EEntryKind.SandboxWake && entry.key === props.latestWakeKey}
      {...(entry.kind === EEntryKind.ToolsRan && props.trailing ? { trailing: true } : {})}
      {...(entry.kind === EEntryKind.TurnEnded && props.turnSummaries !== undefined
        ? { turnSummary: props.turnSummaries.get(entry.key) }
        : {})}
      continues={
        props.previous?.kind === ESpawnDisplayKind.Entry &&
        props.previous.entry.kind === EEntryKind.ToolsRan
      }
    />
  )
}
