import type {
  Attachment,
  EventDraft,
  SaidFile,
  SaidImage,
  SaidUpload,
  ThreadId,
} from '@dltech/atlas-core'
import type {
  CapabilitySet,
  PendingEntryWire,
  PrStateWire,
  RosterWire,
  RuntimeCheckpoint,
  SubscriptionsWire,
  TerminalExitWire,
  TerminalOutputWire,
} from '@dltech/atlas-wire/web'

import type { DeltaChannel, Unsubscribe } from './delta-channel-types'
import type { ChannelSignal } from './signal'
import type { TurnOutcome } from './turn-outcome'
import type { EClientRequest } from './channel-wire'
import type { ConnectionView } from './connection-view'

export type ChannelConnection = ConnectionView

export type ChannelReload = { sinceEventSeq: number }

export type ChannelFailure = { message: string }

/** What the serve said about itself at greet — whether the turn it was running survived, and whether it vouches the client's durable log is whole. */
export type ChannelReady = { turnInFlight: boolean; transcriptCurrent?: boolean | undefined }

/** The far side received the interrupt frame and aborted the turn it was driving. */
export type InterruptAck = { turnInFlight: boolean }

export type ThreadRenamedFrame = { threadId: ThreadId; title: string }

export type ThreadTitlingFrame = { threadId: ThreadId; titling: boolean }

export type ThreadModelChangedFrame = { threadId: ThreadId; model: { ref: string; effort: string } }

export type SandboxAttachment = { url: string; token: string }

export type ScopedSignal = {
  threadId: ThreadId
  signal: ChannelSignal
}

export type RemoteDeltaChannel = DeltaChannel & {
  readonly threadId: ThreadId
  send(args: {
    text: string
    requestId?: string | undefined
    images?: readonly SaidImage[] | undefined
    files?: readonly SaidFile[] | undefined
    uploads?: readonly SaidUpload[] | undefined
    attachments?: readonly Attachment[] | undefined
    context?: readonly EventDraft[] | undefined
    /** The family thread the message addresses; absent addresses the served root thread. */
    threadId?: ThreadId | undefined
  }): void
  run(args?: { resume?: boolean }): void
  interrupt(): void
  pause(): void
  resume(): void
  dismissFailure(args: { failureSeq: number }): boolean
  request(args: { op: EClientRequest; params: unknown }): Promise<unknown>
  requestIfConnected?(args: { op: EClientRequest; params: unknown }): Promise<unknown> | undefined
  connection(): ChannelConnection
  onConnection(listener: (connection: ChannelConnection) => void): Unsubscribe
  onReload(listener: (reload: ChannelReload) => void): Unsubscribe
  onReady(listener: (ready: ChannelReady) => void): Unsubscribe
  /** What the attached serve advertised on its last Ready; empty until one arrives. */
  capabilities(): CapabilitySet
  onInterruptAck(listener: (ack: InterruptAck) => void): Unsubscribe
  onRoster(listener: (roster: RosterWire) => void): Unsubscribe
  onPrStates(listener: (states: readonly PrStateWire[]) => void): Unsubscribe
  onSubscriptions(listener: (subscriptions: SubscriptionsWire) => void): Unsubscribe
  pendingEntries(args?: { threadId?: ThreadId | undefined }): readonly PendingEntryWire[]
  onPendingChanged(listener: (entries: readonly PendingEntryWire[]) => void): Unsubscribe
  /** The scoped thread's pending queue; untagged frames land under the channel's root thread. */
  pendingEntriesOf(args: { threadId: ThreadId }): readonly PendingEntryWire[]
  onPendingChangedOf(
    threadId: ThreadId,
    listener: (entries: readonly PendingEntryWire[]) => void,
  ): Unsubscribe
  /** Working and events echoes for any family thread, tagged by the serve; untagged frames read as the root thread's. */
  onScopedSignal(listener: (scoped: ScopedSignal) => void): Unsubscribe
  onThreadRenamed(listener: (renamed: ThreadRenamedFrame) => void): Unsubscribe
  onThreadTitling(listener: (frame: ThreadTitlingFrame) => void): Unsubscribe
  onThreadModelChanged(listener: (changed: ThreadModelChangedFrame) => void): Unsubscribe
  onTurnEnded(listener: (outcome: TurnOutcome) => void): Unsubscribe
  onError(listener: (failure: ChannelFailure) => void): Unsubscribe
  onServerError(listener: (failure: ChannelFailure) => void): Unsubscribe
  checkpoint?(): RuntimeCheckpoint | null
  onCheckpoint?(listener: (checkpoint: RuntimeCheckpoint) => void): Unsubscribe
  /** Feeds a lifecycle record read out of band (the API status) through the same rules as an in-band checkpoint. */
  observeCheckpoint(checkpoint: RuntimeCheckpoint): void
  detach?(): void
  onDetached?(listener: (reason: string) => void): Unsubscribe
  /** The live attachment coordinates, absent while the channel has never been attached. */
  attachment(): SandboxAttachment | undefined
  /** Dials a fresh attachment; the view reads Waking until its serve greets. */
  wake(args: SandboxAttachment): void
  /** The optimistic Waking signal for the gap before a caller-run wake hands over an attachment. */
  beginWake(): void
  /** A caller-run wake turned out to be a serve swap: the view reads Updating until the wake settles. */
  beginRotation(): void
  /** A caller-run wake failed: the view reads Disconnected with the reason, and waiting requests fail. */
  failWake(args: { reason: string }): void
  /** Runs the injected sandbox wake from any state but a live socket or a wake already under way. */
  reconnect(): void
  /** Sends the far side has not yet acknowledged committing. */
  unackedSendCount(): number
  close(): void
}

export type TerminalFrameChannel = {
  onTerminalOutput(listener: (output: TerminalOutputWire) => void): Unsubscribe
  onTerminalExit(listener: (exit: TerminalExitWire) => void): Unsubscribe
}
