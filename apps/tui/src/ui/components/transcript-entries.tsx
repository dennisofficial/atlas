import React from 'react'

import { EEntryKind, type SignInEntry, type TranscriptEntry } from '@dltech/atlas-client/transcript'

import type { MountSection } from '../entry-window'
import { latestWakeOf, type PodStartSignal } from '../pod-start-signal'
import { openedInjectionsOf, type OpenedInjections } from './blocks/system-context-expansion'
import { openedSubsetOf, type OpenedSubsets } from './blocks/tool-run-expansion'
import { EntryView } from './entry-view'
import { NewDivider, UNSEEN_ANCHOR_ID } from './new-divider'

export function mountedEntriesOf(args: {
  entries: readonly TranscriptEntry[]
  sections: readonly MountSection[]
  width: number
  anchorIndex: number
  opened: ReadonlySet<string>
  openedSubsets: OpenedSubsets
  openedInjections: OpenedInjections
  onToggle: (key: string) => void
  onBeginSignIn?: (entry: SignInEntry) => void
  cwd: string
  faded: boolean
  podStart?: PodStartSignal
}): React.ReactNode[] {
  const mounted: React.ReactNode[] = []
  const latestWakeKey = latestWakeOf(args.entries)?.key ?? null

  args.sections.forEach((section, sectionIndex) => {
    if (section.kind === 'spacer') {
      mounted.push(<box key={`spacer:${sectionIndex}`} height={section.height} flexShrink={0} />)
      return
    }

    for (let index = section.span.start; index < section.span.end; index += 1) {
      const entry = args.entries[index]
      if (entry === undefined) continue

      mounted.push(
        <box key={entry.key} id={entry.key} flexDirection="column" opacity={args.faded ? 0.4 : 1}>
          {index === args.anchorIndex ? (
            <box id={UNSEEN_ANCHOR_ID} flexDirection="column">
              {index > 0 ? <NewDivider width={args.width} /> : null}
            </box>
          ) : null}
          <EntryView
            entry={entry}
            width={args.width}
            expanded={args.opened.has(entry.key)}
            {...(entry.kind === EEntryKind.ToolsRan
              ? {
                  opened: openedSubsetOf({
                    cache: args.openedSubsets,
                    run: entry.run,
                    opened: args.opened,
                  }),
                }
              : {})}
            {...(entry.kind === EEntryKind.SystemContext
              ? {
                  opened: openedInjectionsOf({
                    cache: args.openedInjections,
                    entry,
                    opened: args.opened,
                  }),
                }
              : {})}
            onToggle={args.onToggle}
            {...(args.onBeginSignIn === undefined ? {} : { onBeginSignIn: args.onBeginSignIn })}
            cwd={args.cwd}
            {...(entry.kind === EEntryKind.SandboxWake && args.podStart !== undefined
              ? { podStart: args.podStart }
              : {})}
            latestWake={entry.kind === EEntryKind.SandboxWake && entry.key === latestWakeKey}
            continues={args.entries[index - 1]?.kind === EEntryKind.ToolsRan}
          />
        </box>,
      )
    }
  })

  return mounted
}
