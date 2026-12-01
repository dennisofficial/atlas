'use client'

import type { SandboxCompute } from '@dltech/atlas-core'
import { sandboxCostLabelOf, usageSummaryOf } from '@dltech/atlas-session-details'
import type { ReactNode } from 'react'

import { useNowEvery } from '@/features/threads/data/use-now'

import { useSessionPaneValue } from '../pane-value'

const ELAPSED_TICK_MS = 30_000

const SANDBOX_TICK_MS = 5_000

function SandboxCost({ compute }: { compute: SandboxCompute }) {
  const running = compute.tick !== null
  const now = useNowEvery({ enabled: running, tickMs: SANDBOX_TICK_MS })
  const label = sandboxCostLabelOf({ compute, now })
  if (label === null) return null
  return <UsageStat value={label} unit="sandbox" />
}

function UsageStat(props: { value: ReactNode; unit: string; title?: string }) {
  return (
    <span title={props.title} className="whitespace-nowrap">
      <span className="text-foreground">{props.value}</span>
      <span className="text-muted-foreground"> {props.unit}</span>
    </span>
  )
}

function UsageLine({ start, end }: { start: ReactNode; end: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="flex min-w-0 flex-wrap gap-x-2.5">{start}</span>
      <span className="shrink-0">{end}</span>
    </div>
  )
}

export function SessionDetailsHeader() {
  const { startedAt, view } = useSessionPaneValue()
  const now = useNowEvery({ enabled: startedAt !== undefined, tickMs: ELAPSED_TICK_MS })
  const compute = view.compute
  const summary = usageSummaryOf({ spend: view.spend, compute, startedAt, now })
  if (summary === null) return null
  const { spent, sandbox, elapsed, tokens, cached, hasSpend } = summary
  const hasCostLine = spent !== null || sandbox !== null || elapsed !== null
  const hasTokenLine = tokens !== null || cached !== null

  return (
    <header data-session-summary className="flex flex-col gap-1 text-xs leading-5 tabular-nums">
      <div data-session-spend={hasSpend || undefined} className="contents">
        {hasCostLine ? (
          <UsageLine
            start={
              <>
                {spent === null ? null : <UsageStat value={spent} unit="spent" />}
                {sandbox === null || compute === undefined ? null : (
                  <SandboxCost compute={compute} />
                )}
              </>
            }
            end={elapsed === null ? null : <UsageStat value={elapsed} unit="running" />}
          />
        ) : null}
        {hasTokenLine ? (
          <UsageLine
            start={
              tokens === null ? null : (
                <>
                  <UsageStat value={tokens.input} unit="in" title="Input tokens" />
                  <UsageStat value={tokens.output} unit="out" title="Output tokens" />
                </>
              )
            }
            end={
              cached === null ? null : (
                <UsageStat
                  value={`${cached.percent}%`}
                  unit="cached"
                  title={`${cached.tokens} tokens read from cache`}
                />
              )
            }
          />
        ) : null}
      </div>
    </header>
  )
}
