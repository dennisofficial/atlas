import { ESessionConnection } from '@dltech/atlas-client/stream'
import { agentLabelOf, agentOf } from '@dltech/atlas-client/transcript'
import type { UsageReportDto } from '@dltech/atlas-protocol'
import { useEffect, useMemo, useState } from 'react'

import { useAuth } from '../../auth/auth-provider'
import type { ContextMeter } from '../composer/context-reading'
import { usePlanUsage } from '../composer/use-plan-usage'
import { agentLinksOf, type AgentLinks } from './agent-links'
import { sameAgentLinks, useStable } from './stable-values'
import type { McpIcons } from '../components/mcp-icons'
import type { RowResume } from '../stopped-line'
import type { ThreadView } from './rows'
import { type AgentModelChoice, useAgentModelChoice } from './use-agent-model-choice'
import { type AgentMessages, useAgentMessages } from './use-agent-messages'
import { useSession } from './use-session'
import { useSessionResume } from './use-session-resume'
import { useSessionRows } from './use-session-rows'
import { useSessionSummary } from './use-session-summary'
import { useMcpIcons } from './use-mcp-icons'
import { useThreadView } from './use-thread-view'

const TICK_MS = 1_000

export type AgentScreen = ThreadView & {
  now: number
  title: string
  agentFailure: string | undefined
  agentLinks: AgentLinks
  mcpIcons: McpIcons
  resume: RowResume
  notice: string | undefined
  loaded: boolean
  failedToLoad: boolean
  loadOlder: () => Promise<number>
  writable: boolean
  model: AgentModelChoice | undefined
  context: ContextMeter | null
  usage: UsageReportDto | null
  messages: AgentMessages
}

export function useAgentScreen(args: {
  sessionId: string
  agentId: string
  parentThreadId?: string | undefined
}): AgentScreen {
  const { api } = useAuth()
  const { sessionId, agentId, parentThreadId } = args
  const child = useSession({ sessionId, threadId: agentId, api })
  const parent = useSession({ sessionId, threadId: parentThreadId, api })
  const [now, setNow] = useState(() => Date.now())
  const [notice, setNotice] = useState<string | undefined>(undefined)

  const agent = useMemo(
    () => agentOf({ events: parent.snapshot.foldable, agentId }),
    [parent.snapshot.foldable, agentId],
  )
  const working = agent?.running ?? false
  const view = useThreadView({ snapshot: child.snapshot })
  const resume = useSessionResume({
    sessionId,
    agentId,
    api,
    snapshot: {
      foldable: child.snapshot.foldable,
      status: child.snapshot.status ?? parent.snapshot.status,
    },
    view,
    onNotice: setNotice,
  })
  const mcpIcons = useMcpIcons(parent.snapshot.view)
  const agentLinks = useStable({
    value: useMemo(() => agentLinksOf({ events: child.snapshot.events }), [child.snapshot.events]),
    same: sameAgentLinks,
  })
  const sessionRows = useSessionRows()
  const { summary } = useSessionSummary({ api, sessionId, rows: sessionRows })
  const model = useAgentModelChoice({
    api,
    sessionId,
    agentId,
    recorded: agent?.model,
    onNotice: setNotice,
  })
  const usage = usePlanUsage({ api, modelRef: model?.pinnedRef ?? null, working })
  const messages = useAgentMessages({
    api,
    sessionId,
    agentId,
    parentThreadId,
    snapshot: child.snapshot,
    view,
    working,
    now,
    onNotice: setNotice,
  })

  useEffect(() => {
    if (!working) return undefined
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), TICK_MS)
    return () => clearInterval(timer)
  }, [working])

  const loaded =
    child.snapshot.events.length > 0 || child.snapshot.connection === ESessionConnection.Live

  return {
    ...view,
    working,
    now,
    title: agentLabelOf(agent),
    agentFailure: agent?.failure,
    agentLinks,
    mcpIcons,
    resume,
    notice,
    loaded,
    failedToLoad: child.snapshot.error !== undefined && child.snapshot.events.length === 0,
    loadOlder: child.loadOlder,
    writable: summary !== undefined && summary.archivedAt === null,
    model,
    context: child.snapshot.view?.context ?? null,
    usage,
    messages,
  }
}
