'use client'

import { WifiOffIcon } from 'lucide-react'
import { useMemo } from 'react'
import { toast } from 'sonner'

import { requestResume, resumePendingOf } from '@dltech/atlas-client/session'
import { agentOf, podStartFactsOf } from '@dltech/atlas-client/transcript'
import { EAgentStatus, agentFailureOf, resumableOf, resumePointOf } from '@dltech/atlas-core'
import { contextOfView } from '@dltech/atlas-session-details'

import { messageOf } from '@/features/threads/data/message-of'

import {
  ThreadPanelProvider,
  useThreadPanel,
  type ThreadPanelValue,
} from '@/features/threads/panel/thread-panel-context'
import { TabPlaceholder } from '@/features/threads/panel/tab-placeholder'
import { TranscriptLoading } from '@/features/threads/panel/agents/agents-skeletons'
import { ThreadTranscript } from '@/features/threads/thread-transcript'
import { SessionDiagramRepairProvider } from '@/features/threads/data/session-diagram-repair-provider'

import { crewStatusLabelOf } from '../data/crew-status-label'
import { agentAlive } from '../data/agent-alive'
import { sessionsApi } from '../data/sessions-api'
import { sessionStateLineOf } from '../data/session-state'
import { useSessionTranscript } from '../data/use-session-transcript'
import { useDiagramRepairedTranscript } from '../data/use-session-diagram-transcript'
import { useSessionPaneValue } from '../panel/pane-value'
import { AgentComposer } from './agent-composer'
import {
  AgentFailureNotice,
  AgentPanelHeader,
  type AgentIdentity,
  type BackLabel,
} from './agent-panel-header'
import { EAgentPanelState, agentPanelStateOf } from './agent-panel-state'
import { useAgentSteering } from './use-agent-steering'
import { useAgentStream } from './use-agent-stream'

const SESSION_BACK: BackLabel = { text: 'Session', aria: 'Back to session' }

const PARENT_BACK: BackLabel = {
  text: 'Sub-agent',
  aria: 'Back to the sub-agent that started this one',
}

function useMainAgentIdentity(agentId: string): AgentIdentity {
  const { view } = useSessionPaneValue()
  const row = view.agentRows.find((candidate) => candidate.agentId === agentId)
  return {
    agentType: row?.agentType,
    intent: row?.intent,
    status: row === undefined ? undefined : crewStatusLabelOf(row.status),
    working: row?.status === EAgentStatus.Running,
    alive: row !== undefined && agentAlive(row.status),
    failure:
      row === undefined
        ? undefined
        : agentFailureOf({ status: row.status, failureCause: row.failureCause }),
    model: row?.model,
  }
}

function useNestedAgentIdentity(args: { agentId: string; parentAgentId: string }): AgentIdentity {
  const { sessionId } = useSessionPaneValue()
  const { snapshot } = useAgentStream({ sessionId, agentId: args.parentAgentId })
  const agent = useMemo(
    () => agentOf({ events: snapshot.foldable, agentId: args.agentId }),
    [snapshot.foldable, args.agentId],
  )
  return {
    agentType: agent?.agentType,
    intent: agent?.intent,
    status: agent?.running === true ? crewStatusLabelOf(EAgentStatus.Running) : undefined,
    working: agent?.running ?? false,
    alive: agent?.running ?? false,
    failure: agent?.failure,
    model: agent?.model,
  }
}

function AgentPanelBody({
  agentId,
  identity,
  backLabel,
  steerable,
  onClose,
}: {
  agentId: string
  identity: AgentIdentity
  backLabel: BackLabel
  steerable: boolean
  onClose: () => void
}) {
  const { sessionId, status, readOnly } = useSessionPaneValue()
  const panel = useThreadPanel()
  const { snapshot, loadOlder } = useAgentStream({ sessionId, agentId })
  const transcript = useSessionTranscript({ snapshot })
  const { items: transcriptItems, repairDiagram } = useDiagramRepairedTranscript({
    sessionId,
    items: transcript.items,
  })
  const state = agentPanelStateOf(snapshot)
  const {
    steering,
    transcript: shownItems,
    queued,
    lastSentClientId,
  } = useAgentSteering({
    sessionId,
    agentId,
    working: identity.alive,
    snapshot,
    items: transcriptItems,
    spawns: transcript.spawns,
  })
  const resume = useMemo(() => {
    if (!resumableOf(resumePointOf({ events: snapshot.foldable }))) return null
    return {
      pending: resumePendingOf(status?.commands),
      onResume: () => {
        requestResume({ api: sessionsApi, sessionId, agentId }).catch((failure: unknown) => {
          toast.error(messageOf(failure))
        })
      },
    }
  }, [snapshot.foldable, status?.commands, sessionId, agentId])
  const nestedPanel = useMemo<ThreadPanelValue>(
    () => ({
      ...panel,
      agentId,
      agentParentId: undefined,
      openAgent: (childId: string) => panel.openAgent(childId, agentId),
    }),
    [panel, agentId],
  )
  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col bg-card">
      <AgentPanelHeader
        agentId={agentId}
        identity={identity}
        backLabel={backLabel}
        resume={readOnly ? null : resume}
        onClose={onClose}
      />
      <div className="min-h-0 flex-1 overflow-auto">
        <AgentFailureNotice failure={identity.failure} />
        {state === EAgentPanelState.Error ? (
          <TabPlaceholder
            icon={<WifiOffIcon />}
            title="Transcript unavailable"
            description={
              sessionStateLineOf({
                status: undefined,
                connection: snapshot.connection,
                error: snapshot.error,
              }) ?? 'The sub-agent transcript could not be read.'
            }
          />
        ) : null}
        {state === EAgentPanelState.Loading ? (
          <TranscriptLoading />
        ) : state === EAgentPanelState.Ready ? (
          <ThreadPanelProvider value={nestedPanel}>
            <SessionDiagramRepairProvider repairDiagram={readOnly ? null : repairDiagram}>
              <ThreadTranscript
                sessionId={sessionId}
                items={shownItems}
                queued={queued}
                lastSentClientId={lastSentClientId}
                answers={transcript.answers}
                spawns={transcript.spawns}
                failureCard={null}
                failedLabel={null}
                podStart={podStartFactsOf(status)}
                working={identity.working}
                onRetryBoot={() => undefined}
                rewind={null}
                summarise={null}
                onLoadOlder={loadOlder}
              />
            </SessionDiagramRepairProvider>
          </ThreadPanelProvider>
        ) : null}
      </div>
      {readOnly || state !== EAgentPanelState.Ready ? null : (
        <AgentComposer
          sessionId={sessionId}
          agentId={agentId}
          model={identity.model}
          steering={steerable ? steering : null}
          context={snapshot.view === undefined ? null : contextOfView(snapshot.view)}
        />
      )}
    </div>
  )
}

function MainAgentPanel({ agentId, onClose }: { agentId: string; onClose: () => void }) {
  const identity = useMainAgentIdentity(agentId)
  return (
    <AgentPanelBody
      agentId={agentId}
      identity={identity}
      backLabel={SESSION_BACK}
      steerable
      onClose={onClose}
    />
  )
}

function NestedAgentPanel({
  agentId,
  parentAgentId,
  onClose,
}: {
  agentId: string
  parentAgentId: string
  onClose: () => void
}) {
  const identity = useNestedAgentIdentity({ agentId, parentAgentId })
  return (
    <AgentPanelBody
      agentId={agentId}
      identity={identity}
      backLabel={PARENT_BACK}
      steerable={false}
      onClose={onClose}
    />
  )
}

export function SessionAgentPanel({
  agentId,
  parentAgentId,
  onClose,
}: {
  agentId: string
  parentAgentId?: string | undefined
  onClose: () => void
}) {
  if (parentAgentId === undefined)
    return <MainAgentPanel key={agentId} agentId={agentId} onClose={onClose} />
  return (
    <NestedAgentPanel
      key={agentId}
      agentId={agentId}
      parentAgentId={parentAgentId}
      onClose={onClose}
    />
  )
}
