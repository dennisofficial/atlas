'use client'

import { useMemo, useState } from 'react'

import { pullRequestRowOf, subscriptionOf, withPolledCoverage } from '@dltech/atlas-session-details'
import {
  EPullRequestRowLayout,
  PullRequestRowItem,
} from '@/features/threads/panel/details/pull-request-row'
import { useRepoCoverage } from '@/features/repo-tracking/repo-tracking-source'

import { useSessionPaneValue } from '../pane-value'
import { PullRequestBell } from './pull-request-bell'
import { RowsToggle, SectionHead } from './rows'
import { RetainedRows, Reveal } from './reveal'

const VISIBLE_ROWS = 3

export function SessionGithubSection() {
  const { view } = useSessionPaneValue()
  const [expanded, setExpanded] = useState(false)
  const repos = useMemo(() => view.entries.map((entry) => entry.repo), [view.entries])
  const tracking = useRepoCoverage({ repos })
  const entries = useMemo(
    () => withPolledCoverage({ entries: view.entries, tracking }),
    [view.entries, tracking],
  )
  const visible = expanded ? entries : entries.slice(0, VISIBLE_ROWS)
  const handleToggle = () => setExpanded((held) => !held)

  return (
    <Reveal open={entries.length > 0} section>
      <section data-session-pull-requests aria-label="Pull requests" className="flex flex-col">
        <SectionHead title="Pull requests" count={entries.length} />
        <div className="flex flex-col gap-0.5">
          <RetainedRows
            rows={visible}
            rowKey={(entry) => `${entry.repo}#${entry.number}`}
            render={({ row: entry, open, onExited }) => {
              const row = pullRequestRowOf(entry)
              return (
                <Reveal open={open} onExited={onExited}>
                  <PullRequestRowItem
                    key={row.key}
                    row={row}
                    layout={EPullRequestRowLayout.Row}
                    checkoutBranch={view.branch}
                    watching={subscriptionOf({ entry, rows: view.subscriptionRows }) !== undefined}
                    bell={<PullRequestBell entry={entry} />}
                  />
                </Reveal>
              )
            }}
          />
        </div>
        {entries.length > VISIBLE_ROWS ? (
          <RowsToggle expanded={expanded} onToggle={handleToggle}>
            {expanded ? 'Show fewer' : `Show all (${entries.length})`}
          </RowsToggle>
        ) : null}
      </section>
    </Reveal>
  )
}
