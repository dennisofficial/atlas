'use client'

import { useState } from 'react'

import { EShellRowTone, ShellRow } from '@dltech/atlas-ui/ai/shell-row'
import { SubagentGroup, type SubagentGroupMark } from '@dltech/atlas-ui/ai/subagent-group'
import {
  ESubagentRowStatus,
  SubagentRow,
  type SubagentRowModel,
} from '@dltech/atlas-ui/ai/subagent-row'
import {
  agentMembersOf,
  cardMemberRunning,
  cardSummaryOf,
  ECardMemberKind,
  EShellTone,
  ESpawnDetailTone,
  ESpawnTone,
  formatElapsed,
  spawnCapOf,
  spawnDetailOf,
  spawnElapsedOf,
  spawnModelOf,
  spawnToneOf,
  SPAWN_LIST_CAP,
  type CardMember,
  type ShellCardItem,
} from '@dltech/atlas-client/transcript'
import { brandOfModel } from '@dltech/atlas-ui/brand'
import { Button } from '@dltech/atlas-ui/components/button'

import { spawnDomId, type SpawnItem } from '../data/transcript-agents'
import { useSpawnGroupDisclosure } from './spawn-group-disclosure'

const ROW_STATUS: Record<ESpawnTone, ESubagentRowStatus> = {
  [ESpawnTone.Running]: ESubagentRowStatus.Running,
  [ESpawnTone.Done]: ESubagentRowStatus.Done,
  [ESpawnTone.Stopped]: ESubagentRowStatus.Stopped,
  [ESpawnTone.Failed]: ESubagentRowStatus.Failed,
}

function rowModelOf(item: SpawnItem): SubagentRowModel | undefined {
  const model = spawnModelOf(item)
  if (model === null) return undefined
  const brand = brandOfModel(model)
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
      files={item.files}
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
  const brand = model === null ? undefined : brandOfModel(model)
  return {
    key: item.id,
    ...(brand === undefined ? {} : { brand }),
    monogram: (model?.label ?? item.agentType).charAt(0),
    running: spawnToneOf(item.status) === ESpawnTone.Running,
  }
}

const SHELL_TONE: Record<EShellTone, EShellRowTone> = {
  [EShellTone.Running]: EShellRowTone.Running,
  [EShellTone.Done]: EShellRowTone.Done,
  [EShellTone.Failed]: EShellRowTone.Failed,
}

const shellElapsedOf = (item: ShellCardItem, now: number): string => {
  const start = item.at === undefined ? Number.NaN : Date.parse(item.at)
  if (Number.isNaN(start)) return formatElapsed(0)
  const running = item.tone === EShellTone.Running
  const end = running ? now : Date.parse(item.endedAt ?? '')
  return formatElapsed(Number.isNaN(end) ? 0 : Math.max(0, end - start))
}

function ShellRowView({ item, now }: { item: ShellCardItem; now: number }) {
  return (
    <ShellRow
      title={item.command}
      tone={SHELL_TONE[item.tone]}
      elapsed={shellElapsedOf(item, now)}
      {...(item.description === undefined ? {} : { detail: item.description })}
    />
  )
}

type WebCardMember = CardMember<SpawnItem>

function memberMarkOf(member: WebCardMember): SubagentGroupMark {
  if (member.kind === ECardMemberKind.Agent) return markOf(member.item)
  return {
    key: member.item.id,
    monogram: '',
    running: member.item.tone === EShellTone.Running,
    terminal: true,
  }
}

export function SpawnGroupView({
  groupKey,
  members,
  now,
  onOpenAgent,
}: {
  groupKey: string
  members: WebCardMember[]
  now: number
  onOpenAgent: ((id: string) => void) | null
}) {
  const [showAll, setShowAll] = useState(false)
  const disclosure = useSpawnGroupDisclosure()
  const handleOpenChange = (open: boolean) => disclosure?.setOpen({ key: groupKey, open })
  const summary = cardSummaryOf({ members, now })
  const capped = spawnCapOf({
    members,
    isRunning: cardMemberRunning,
    shown: SPAWN_LIST_CAP,
  })
  const visible = showAll ? members : capped.visible
  return (
    <SubagentGroup
      title={summary.title}
      counts={summary.counts}
      span={formatElapsed(summary.spanMs)}
      running={summary.running}
      failed={summary.failed}
      stopped={summary.stopped}
      marks={members.map(memberMarkOf)}
      {...(disclosure === null ? {} : { open: disclosure.isOpen(groupKey) })}
      onOpenChange={handleOpenChange}
    >
      {visible.map((member) =>
        member.kind === ECardMemberKind.Agent ? (
          <SpawnRowView
            key={member.item.id}
            item={member.item}
            now={now}
            onOpenAgent={onOpenAgent}
          />
        ) : (
          <ShellRowView key={member.item.id} item={member.item} now={now} />
        ),
      )}
      {showAll || capped.hidden === 0 ? null : (
        <Button
          variant="ghost"
          size="xs"
          className="mt-0.5 self-start text-muted-foreground"
          onClick={() => setShowAll(true)}
        >
          {`Show all ${members.length}`}
        </Button>
      )}
    </SubagentGroup>
  )
}

export function SpawnRunsView({
  groupKey,
  rows,
  now,
  onOpenAgent,
}: {
  groupKey: string
  rows: SpawnItem[]
  now: number
  onOpenAgent: ((id: string) => void) | null
}) {
  return (
    <SpawnGroupView
      groupKey={groupKey}
      members={agentMembersOf(rows)}
      now={now}
      onOpenAgent={onOpenAgent}
    />
  )
}
