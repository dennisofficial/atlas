'use client'

import { useState } from 'react'

import { isTeammateType } from '@dltech/atlas-core'
import { EAgentDisplay } from '@dltech/atlas-ui/ai/agent-status'
import { AgentMessage } from '@dltech/atlas-ui/ai/message'
import { MessageAttachments } from '@dltech/atlas-ui/ai/message-images'
import { SubagentGroup, type SubagentGroupMark } from '@dltech/atlas-ui/ai/subagent-group'
import {
  ESubagentRowStatus,
  SubagentRow,
  type SubagentRowModel,
} from '@dltech/atlas-ui/ai/subagent-row'
import { SubagentReports } from '@dltech/atlas-ui/ai/subagent-report'
import {
  agentMessageCaption,
  ESpawnDetailTone,
  ESpawnRunKind,
  ESpawnTone,
  formatElapsed,
  messageTimeOf,
  spawnDetailOf,
  spawnElapsedOf,
  spawnGroupSummaryOf,
  spawnCapOf,
  spawnModelOf,
  spawnRunsOf,
  spawnToneOf,
  SPAWN_LIST_CAP,
} from '@dltech/atlas-client/transcript'
import { brandOfProvider } from '@dltech/atlas-ui/brand'
import { Button } from '@dltech/atlas-ui/components/button'

import { spawnDomId, type ReportItem, type SpawnItem } from '../data/transcript-agents'
import { useAttachmentSources, useAttachmentViews } from '../data/use-attachment-views'
import { useOptionalThreadPanel } from '../panel/thread-panel-context'
import { CapturedSourcesProvider } from './captured-sources'
import { LiveFileFallbackProvider } from './live-file-fallback'
import { TranscriptMarkdown } from './transcript-markdown'

const ROW_STATUS: Record<ESpawnTone, ESubagentRowStatus> = {
  [ESpawnTone.Running]: ESubagentRowStatus.Running,
  [ESpawnTone.Done]: ESubagentRowStatus.Done,
  [ESpawnTone.Stopped]: ESubagentRowStatus.Stopped,
  [ESpawnTone.Failed]: ESubagentRowStatus.Failed,
}

function rowModelOf(item: SpawnItem): SubagentRowModel | undefined {
  const model = spawnModelOf(item)
  if (model === null) return undefined
  const brand = brandOfProvider(model.providerId)
  return brand === undefined ? { label: model.label } : { brand, label: model.label }
}

export function SpawnRowView({
  item,
  now,
  onOpenAgent,
}: {
  item: SpawnItem
  now: number
  onOpenAgent: ((id: string) => void) | null
}) {
  const tone = spawnToneOf(item.status)
  const detail = spawnDetailOf(item)
  const handleOpen = () => onOpenAgent?.(item.agentId)
  return (
    <SubagentRow
      id={spawnDomId(item.agentId)}
      title={item.intent}
      status={ROW_STATUS[tone]}
      model={rowModelOf(item)}
      agentType={item.agentType}
      elapsed={spawnElapsedOf({ item, now })}
      files={tone === ESpawnTone.Running ? undefined : item.files}
      detail={
        detail === null
          ? undefined
          : {
              text: detail.text,
              error: detail.tone === ESpawnDetailTone.Error,
              live: detail.live,
            }
      }
      onOpen={onOpenAgent === null ? undefined : handleOpen}
    />
  )
}

function markOf(item: SpawnItem): SubagentGroupMark {
  const model = spawnModelOf(item)
  const brand = model === null ? undefined : brandOfProvider(model.providerId)
  return {
    key: item.id,
    ...(brand === undefined ? {} : { brand }),
    monogram: (model?.label ?? item.agentType).charAt(0),
    running: spawnToneOf(item.status) === ESpawnTone.Running,
  }
}

export function SpawnGroupView({
  items,
  now,
  onOpenAgent,
}: {
  items: SpawnItem[]
  now: number
  onOpenAgent: ((id: string) => void) | null
}) {
  const [showAll, setShowAll] = useState(false)
  const summary = spawnGroupSummaryOf({ items, now })
  const capped = spawnCapOf({
    members: items,
    isRunning: (item) => spawnToneOf(item.status) === ESpawnTone.Running,
    shown: SPAWN_LIST_CAP,
  })
  const visible = showAll ? items : capped.visible
  return (
    <SubagentGroup
      title={summary.title}
      counts={summary.counts}
      span={formatElapsed(summary.spanMs)}
      running={summary.running}
      marks={items.map(markOf)}
    >
      {visible.map((item) => (
        <SpawnRowView key={item.id} item={item} now={now} onOpenAgent={onOpenAgent} />
      ))}
      {showAll || capped.hidden === 0 ? null : (
        <Button
          variant="ghost"
          size="xs"
          className="mt-0.5 self-start text-muted-foreground"
          onClick={() => setShowAll(true)}
        >
          {`Show all ${items.length}`}
        </Button>
      )}
    </SubagentGroup>
  )
}

export function SpawnRunsView({
  rows,
  now,
  onOpenAgent,
}: {
  rows: SpawnItem[]
  now: number
  onOpenAgent: ((id: string) => void) | null
}) {
  const runs = spawnRunsOf({ rows, isSpawn: () => true })
  return (
    <div className="flex flex-col gap-3">
      {runs.map((run) =>
        run.kind === ESpawnRunKind.Group ? (
          <SpawnGroupView
            key={run.rows[0]?.id}
            items={run.rows}
            now={now}
            onOpenAgent={onOpenAgent}
          />
        ) : (
          <SpawnRowView key={run.row.id} item={run.row} now={now} onOpenAgent={onOpenAgent} />
        ),
      )}
    </div>
  )
}

export function ReportNotice({
  item,
  onOpenAgent,
}: {
  item: ReportItem
  onOpenAgent: ((id: string) => void) | null
}) {
  const panel = useOptionalThreadPanel()
  const attachments = useAttachmentViews({
    sessionId: panel?.threadId,
    attachments: item.attachments,
  })
  return (
    <SubagentReports
      reports={[
        {
          id: item.agentId,
          agentType: item.agentType,
          intent: item.intent,
          display: item.failed ? EAgentDisplay.Failed : EAgentDisplay.Done,
          elapsed: item.elapsed,
          report: item.report,
          errorText: item.errorText,
          tail: <MessageAttachments attachments={attachments} />,
        },
      ]}
      onOpen={onOpenAgent ?? undefined}
    />
  )
}

export function ReportMessage({
  item,
  now,
  onOpenAgent,
}: {
  item: ReportItem
  now: number
  onOpenAgent: ((id: string) => void) | null
}) {
  const text = item.report ?? ''
  const panel = useOptionalThreadPanel()
  const attachments = useAttachmentSources({
    sessionId: panel?.threadId,
    attachments: item.attachments,
  })
  const cards = attachments.views.filter(
    (_view, index) => item.attachments?.[index]?.reference !== true,
  )
  const handleOpen = () => onOpenAgent?.(item.agentId)
  const canOpen = onOpenAgent !== null && !isTeammateType(item.agentType)
  return (
    <AgentMessage
      author="Atlas"
      caption={agentMessageCaption(item)}
      timestamp={messageTimeOf({ at: item.at, now })}
      copyText={text}
    >
      <div className="flex flex-col items-start gap-2">
        <CapturedSourcesProvider
          attachments={item.attachments}
          views={attachments.views}
          query={attachments.query}
        >
          <LiveFileFallbackProvider allow={false}>
            <TranscriptMarkdown>{text}</TranscriptMarkdown>
          </LiveFileFallbackProvider>
        </CapturedSourcesProvider>
        <MessageAttachments attachments={cards} />
        {canOpen ? (
          <Button variant="ghost" size="xs" onClick={handleOpen}>
            Open in Agents
          </Button>
        ) : null}
      </div>
    </AgentMessage>
  )
}
