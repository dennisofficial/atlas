import type { BootView } from '@dltech/atlas-client/session'
import type { BlockingCommand, StartFailureView } from '@dltech/atlas-client/stream'
import type { Attachment } from '@dltech/atlas-core'
import type { SessionStatusOutput, SessionViewOutput } from '@dltech/atlas-protocol'

import type { TDetailsFeed } from '../../details/use-details-feed'
import type { McpIcons } from '../components/mcp-icons'
import type { ContextMeter } from '../composer/context-reading'
import type { MessageActionHandlers } from '../message-actions'
import type { SessionNameOf, ThreadRow } from '../rows'
import type { RowResume } from '../stopped-line'
import type { AgentLinks } from './agent-links'
import type { QueuedTranscript } from './queued-transcript'
import type { ThreadView } from './rows'
import type { RunFailureCardModel } from './run-failure-card-model'
import type { SessionHeader } from './session-header'
import type { SessionCommands } from './use-session-commands'
import type { OperatorRequestControl } from './use-operator-request'
import type { SessionRail } from './use-session-rail'
import type { ESummaryState } from './use-resolved-session-summary'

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
