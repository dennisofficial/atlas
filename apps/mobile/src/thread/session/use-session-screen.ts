import { clientOnlyReason } from '@dltech/atlas-commands'
import {
  type BlockingCommand,
  canReconnectOf,
  startFailureOf,
  type StartFailureView,
  workHintOf,
} from '@dltech/atlas-client/stream'
import type { BootView } from '@dltech/atlas-client/session'
import type { Attachment } from '@dltech/atlas-core'
import type { SessionStatusOutput, SessionViewOutput } from '@dltech/atlas-protocol'
import { randomUUID } from 'expo-crypto'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { useAuth } from '../../auth/auth-provider'
import { dismissPresentedForSession } from '../../push/notification-handler'
import type { MessageActionHandlers } from '../message-actions'
import type { SessionNameOf, ThreadRow } from '../rows'
import type { RowResume } from '../stopped-line'
import { agentLinksOf, type AgentLinks } from './agent-links'
import { sameAgentLinks, useStable } from './stable-values'
import type { ContextMeter } from '../composer/context-reading'
import { queuedTranscriptOf, type QueuedTranscript } from './queued-transcript'
import { stagedRowsOf, type ThreadView } from './rows'
import { sessionHeaderOf, type SessionHeader } from './session-header'
import { ESummaryState, useResolvedSessionSummary } from './use-resolved-session-summary'
import { sessionStream } from './session-stream'
import { clientIdOfSend, postStagedSend, type StagedSend } from './staged-send'
import { useSession } from './use-session'
import { type SessionRail, useSessionRail } from './use-session-rail'
import { useStagedSettlement } from './use-staged-settlement'
import { useSessionSyncStatus } from './use-session-sync-status'
import { useSessionNameOf } from './use-session-name-of'
import { useSessionRows } from './use-session-rows'
import type { McpIcons } from '../components/mcp-icons'
import { useMcpIcons } from './use-mcp-icons'
import { useSessionBoot } from './use-session-boot'
import { useThreadView } from './use-thread-view'
import { type TDetailsFeed, useDetailsFeed } from '../../details/use-details-feed'
import { useSessionCommands, type SessionCommands } from './use-session-commands'
import type { RunFailureCardModel } from './run-failure-card-model'
import { useRunFailure } from './use-run-failure'
import { useOperatorRequest, type OperatorRequestControl } from './use-operator-request'
import { useQueuedWithdraw } from './use-queued-withdraw'
import { useRestoredDraft } from './use-restored-draft'
import { useSessionMessageActions } from './use-session-message-actions'
import { useSessionResume } from './use-session-resume'
import { useQuickStopRestore } from './use-quick-stop-restore'
import { useRequestedCommand } from './use-requested-command'
import type { QueuedRestore } from './withdraw-queued'

const TICK_MS = 1_000

export type SessionScreen = ThreadView & {
  now: number
  boot: BootView | null
  stateLine: string | null
  canReconnect: boolean
  header: SessionHeader
  summaryState: ESummaryState
  retrySummary: () => void
  queued: QueuedTranscript
  sessionNameOf: SessionNameOf
  blocking: BlockingCommand | undefined
  startFailure: StartFailureView | undefined
  workHint: string | undefined
  loaded: boolean
  fromCache: boolean
  catchingUp: boolean
  failedToLoad: boolean
  stale: boolean
  context: ContextMeter | null
  view: SessionViewOutput | null
  status: SessionStatusOutput | undefined
  feed: TDetailsFeed
  agentLinks: AgentLinks
  mcpIcons: McpIcons
  stagedRows: ThreadRow[]
  commands: SessionCommands
  operator: OperatorRequestControl
  messageActions: MessageActionHandlers
  runFailure: RunFailureCardModel | null
  resume: RowResume
  restored: { token: number; text: string; attachments: readonly Attachment[] } | undefined
  notice: string | undefined
  loadOlder: () => Promise<number>
  rail: SessionRail
  withdrawEdit: (inboxId: number) => void
  withdrawRemove: (inboxId: number) => void
  send: (message: { text: string; attachments: Attachment[] }) => Promise<boolean>
  stop: () => void
  retry: () => Promise<boolean>
  reconnect: () => void
}

export function useSessionScreen(args: {
  sessionId: string
  fallbackTitle: string | undefined
}): SessionScreen {
  const { sessionId, fallbackTitle } = args
  const { api } = useAuth()
  const { snapshot, loadOlder, loadThrough } = useSession({ sessionId, api })
  const syncStatus = useSessionSyncStatus({ sessionId, snapshot })
  const sessionRows = useSessionRows()
  const liveSummary = useMemo(
    () => sessionRows?.find((row) => row.sessionId === sessionId),
    [sessionRows, sessionId],
  )
  const resolved = useResolvedSessionSummary({
    api,
    sessionId,
    needed: liveSummary === undefined,
  })
  const summary = liveSummary ?? resolved.summary
  const summaryState = liveSummary === undefined ? resolved.state : ESummaryState.Known
  const sessionNameOf = useSessionNameOf(sessionRows)
  const [notice, setNotice] = useState<string | undefined>(undefined)
  const reportHidden = useCallback((name: string) => setNotice(clientOnlyReason(name)), [setNotice])
  const commands = useSessionCommands({ api, sessionId, events: snapshot.foldable, reportHidden })
  const operator = useOperatorRequest({ api, sessionId, snapshot })
  const [now, setNow] = useState(() => Date.now())
  const view = useThreadView({ snapshot })
  const mcpIcons = useMcpIcons(snapshot.view)
  const feed = useDetailsFeed({ snapshot, working: view.working })
  const rail = useSessionRail({ snapshot, rows: view.rows, loadThrough })
  const requested = useRequestedCommand(snapshot)
  const boot = useSessionBoot(snapshot)
  const [staged, setStaged] = useState<readonly StagedSend[]>([])
  const agentLinks = useStable({
    value: useMemo(() => agentLinksOf({ events: snapshot.events }), [snapshot.events]),
    same: sameAgentLinks,
  })
  const { restored, restore } = useRestoredDraft()
  const retryClientId = useRef<string | undefined>(undefined)
  const sent = useRef<ReadonlySet<string>>(new Set())
  const unread = useMemo(
    () =>
      new Set(
        snapshot.pending.pending.flatMap((input) =>
          input.message?.clientId === undefined ? [] : [input.message.clientId],
        ),
      ),
    [snapshot.pending],
  )

  useEffect(() => {
    void dismissPresentedForSession(sessionId).catch(() => undefined)
  }, [sessionId])

  useEffect(() => {
    if (!view.working && !view.waking && requested.blocking === undefined) return undefined
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), TICK_MS)
    return () => clearInterval(timer)
  }, [view.working, view.waking, requested.blocking])

  useQuickStopRestore({ sessionId, quickStops: snapshot.quickStops, sent, restore })

  const stagedRows = useMemo(
    () => (staged.length === 0 ? [] : stagedRowsOf({ snapshot, staged })),
    [snapshot.events, snapshot.status, staged],
  )
  const restoreQueued = useCallback(
    (queued: QueuedRestore) => restore({ text: queued.text, attachments: queued.attachments }),
    [restore],
  )
  const messageActions = useSessionMessageActions({
    sessionId,
    events: snapshot.foldable,
    api,
    requested,
    onRestore: restore,
    onNotice: setNotice,
  })
  const resume = useSessionResume({ sessionId, api, snapshot, view, onNotice: setNotice })
  const withdraw = useQueuedWithdraw({
    api,
    sessionId,
    pending: snapshot.pending,
    foldable: snapshot.foldable,
    onRestore: restoreQueued,
    onNotice: setNotice,
  })

  useStagedSettlement({
    staged,
    events: snapshot.events,
    unread,
    ownedInboxIds: withdraw.ownedInboxIds,
    onSettled: setStaged,
    onRestore: restore,
    onNotice: setNotice,
  })
  const queued = useMemo(
    () => queuedTranscriptOf({ snapshot, staged, now, hiddenInboxIds: withdraw.hiddenInboxIds }),
    [snapshot.pending, snapshot.events, snapshot.status, staged, now, withdraw.hiddenInboxIds],
  )
  const header = useMemo(
    () => sessionHeaderOf({ summary, fallbackTitle }),
    [summary, fallbackTitle],
  )

  const send = useCallback(
    async (message: { text: string; attachments: Attachment[] }): Promise<boolean> => {
      const text = message.text.trim()
      const attachments = message.attachments
      if (api === undefined || (text.length === 0 && attachments.length === 0)) return false
      const clientId = clientIdOfSend({
        retry: retryClientId.current,
        mint: () => randomUUID(),
      })
      retryClientId.current = clientId
      try {
        await postStagedSend({
          sessionId,
          message: { clientId, text, attachments },
          post: (input) => api.sessions.post.mutate(input),
          onPosted: (entry) => {
            retryClientId.current = undefined
            sent.current = new Set([...sent.current, clientId])
            setNotice(undefined)
            setStaged((current) => [...current, entry])
          },
        })
      } catch {
        return false
      }
      return true
    },
    [api, sessionId],
  )

  const stop = useCallback(() => {
    void api?.sessions.stop.mutate({ sessionId }).catch(() => undefined)
  }, [api, sessionId])

  const retry = useCallback(async () => {
    if (api === undefined) return false
    try {
      await api.sessions.retry.mutate({ sessionId })
      return true
    } catch {
      setNotice('Retry failed. Try again.')
      return false
    }
  }, [api, sessionId])

  const reconnect = useCallback(() => {
    if (api !== undefined) sessionStream(api).reconnect()
  }, [api])

  const runFailure = useRunFailure({
    sessionId,
    mainThreadId: summary?.mainThreadId,
    events: snapshot.foldable,
    working: view.working,
    model: commands.model,
    onNotice: setNotice,
    send,
  })

  const loaded = snapshot.cursor !== undefined || snapshot.status !== undefined
  const head = snapshot.events.at(-1)?.seq
  useEffect(() => {
    if (api === undefined || !loaded || view.working) return
    if (head === undefined || head <= 0) return
    void api.sessions.markRead.mutate({ sessionId, seq: head }).catch(() => undefined)
  }, [api, sessionId, loaded, view.working, head])

  return {
    ...view,
    now,
    boot,
    stateLine: syncStatus.line,
    canReconnect: canReconnectOf(snapshot),
    header,
    summaryState,
    retrySummary: resolved.retry,
    queued,
    sessionNameOf,
    blocking: requested.blocking,
    startFailure: startFailureOf(snapshot.status),
    workHint: workHintOf({ status: snapshot.status, now }),
    loaded,
    agentLinks,
    mcpIcons,
    fromCache: snapshot.fromCache,
    catchingUp: syncStatus.catchingUp,
    failedToLoad: snapshot.error !== undefined,
    stale: snapshot.skipped > 0,
    context: snapshot.view?.context ?? null,
    view: snapshot.view ?? null,
    status: snapshot.status,
    stagedRows,
    commands,
    operator,
    messageActions,
    runFailure,
    resume,
    restored,
    notice,
    loadOlder,
    rail,
    withdrawEdit: withdraw.edit,
    withdrawRemove: withdraw.remove,
    send,
    stop,
    retry,
    reconnect,
    feed,
  }
}
