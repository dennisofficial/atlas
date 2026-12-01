import {
  agentDisplayName,
  attachmentsOf,
  type Attachment,
  type SaidUpload,
  type ThreadId,
} from '@dltech/atlas-core'
import type { ControlPlane } from '@dltech/atlas-control'
import type { HeldSessionDeps } from './held-session-deps'
import type { HostTimers } from './ports'
import type { AttachmentCapture } from './record/record-captures'
import { storeTranscriptAttachments } from './record/record-captures'
import type { HostStepPort } from './record/host-step'
import {
  PARENT_ADDRESS,
  type MessageSent,
  type PodCrew,
  type PodMessages,
} from '@dltech/atlas-plugin-sdk'

export const FIND_IDS = 'Find ids with agent_list, list_sessions or list_teammates.'

export type MessageFilesUploader = (args: {
  paths: readonly string[]
  key?: string | undefined
}) => Promise<readonly SaidUpload[]>

export type PodMessagesSource = {
  sessionId: string
  selfAgentId?: string | undefined
  crew: PodCrew
  plane: Pick<ControlPlane, 'messagePeer' | 'reportToSpawner'>
  step?: HostStepPort | undefined
  uploadMessageFiles?: MessageFilesUploader | undefined
  captures?: AttachmentCapture | undefined
  captureThreadId?: ThreadId | undefined
  baseDirectoryOf?: (() => string | undefined) | undefined
  timers?: HostTimers | undefined
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

const refusing = (refused: string): MessageSent => ({
  refused: refused.endsWith('.') ? `${refused} ${FIND_IDS}` : `${refused}. ${FIND_IDS}`,
})

const attachedOf = (attachments: readonly Attachment[] | undefined) =>
  attachments === undefined ? {} : { attachments }

const attachmentsFor = async (args: {
  source: PodMessagesSource
  files: readonly string[]
  clientId?: string | undefined
}): Promise<readonly Attachment[] | { refused: string }> => {
  const upload = args.source.uploadMessageFiles
  if (upload === undefined) {
    return { refused: 'this session cannot read the files to send' }
  }
  try {
    const uploads = await upload({
      paths: args.files,
      ...(args.clientId === undefined ? {} : { key: args.clientId }),
    })
    return attachmentsOf({ uploads })
  } catch (error) {
    return { refused: messageOf(error) }
  }
}

const capturedFor = async (args: {
  source: PodMessagesSource
  text: string
  clientId?: string | undefined
}): Promise<readonly Attachment[]> => {
  const { captures, captureThreadId, timers } = args.source
  if (captures === undefined || captureThreadId === undefined || timers === undefined) return []
  const baseDirectory = args.source.baseDirectoryOf?.()
  const body = await storeTranscriptAttachments({
    body: { type: 'assistant-said', parts: [{ type: 'text', text: args.text }] },
    captures,
    key: `${captureThreadId}:messages.send:${args.clientId ?? 'unkeyed'}`,
    threadId: captureThreadId,
    timers,
    ...(baseDirectory === undefined ? {} : { baseDirectory }),
  })
  return body.type === 'assistant-said' ? (body.attachments ?? []) : []
}

const mergedOf = (args: {
  explicit: readonly Attachment[]
  captured: readonly Attachment[]
}): readonly Attachment[] | undefined => {
  const explicitSources = new Set(
    args.explicit.flatMap((one) => (one.source === undefined ? [] : [one.source])),
  )
  const added = args.captured.filter(
    (one) => one.source === undefined || !explicitSources.has(one.source),
  )
  const merged = [...args.explicit, ...added]
  return merged.length === 0 ? undefined : merged
}

const parentOf = async (params: {
  source: PodMessagesSource
  text: string
  clientId?: string | undefined
  attachments?: readonly Attachment[] | undefined
}): Promise<MessageSent> => {
  const { source, text, clientId, attachments } = params
  const attached = attachedOf(attachments)
  if (source.selfAgentId !== undefined) {
    await source.crew.report({ text, ...(clientId === undefined ? {} : { clientId }), ...attached })
    return { delivered: true, to: PARENT_ADDRESS, queued: false }
  }
  const sent = await source.plane.reportToSpawner({
    sessionId: source.sessionId,
    text,
    ...(clientId === undefined ? {} : { clientId }),
    ...attached,
  })
  return 'refused' in sent
    ? refusing(sent.refused)
    : { delivered: true, to: PARENT_ADDRESS, queued: false }
}

const peerOf = async (params: {
  source: PodMessagesSource
  to: string
  text: string
  clientId?: string | undefined
  attachments?: readonly Attachment[] | undefined
}): Promise<MessageSent> => {
  const { source, to, text, clientId, attachments } = params
  const attached = attachedOf(attachments)
  const said = await source.crew.say({
    agentId: to,
    text,
    ...(clientId === undefined ? {} : { clientId }),
    ...attached,
  })
  if (said !== undefined) {
    const name = agentDisplayName({
      agentType: said.snapshot.agentType,
      intent: said.snapshot.intent,
    })
    return { delivered: true, to, name, queued: said.queued }
  }
  const sent = await source.plane.messagePeer({
    fromSessionId: source.sessionId,
    toSessionId: to,
    text,
    ...(clientId === undefined ? {} : { clientId }),
    ...attached,
  })
  if ('refused' in sent) return refusing(sent.refused)
  return {
    delivered: true,
    to,
    ...(sent.title === null ? {} : { name: sent.title }),
    queued: false,
  }
}

export const podMessagesOf = (source: PodMessagesSource): PodMessages => ({
  send: async ({ to, text, files }) => {
    if (to === source.sessionId) return { refused: `that is this session. ${FIND_IDS}` }
    if (to === source.selfAgentId) return { refused: `that is this sub-agent. ${FIND_IDS}` }
    const step = await source.step?.({
      op: 'messages.send',
      input: { to, text, ...(files === undefined ? {} : { files }) },
    })
    const clientId = step?.key
    const keyed = clientId === undefined ? {} : { clientId }
    const sending = files === undefined || files.length === 0 ? undefined : files
    const explicit =
      sending === undefined ? undefined : await attachmentsFor({ source, files: sending, ...keyed })
    if (explicit !== undefined && 'refused' in explicit) return explicit
    const captured = await capturedFor({ source, text, ...keyed })
    const attachments = mergedOf({
      explicit: explicit === undefined ? [] : explicit,
      captured,
    })
    if (to === PARENT_ADDRESS)
      return await parentOf({ source, text, ...keyed, ...attachedOf(attachments) })
    return await peerOf({ source, to, text, ...keyed, ...attachedOf(attachments) })
  },
})

export const heldMessagesOf = (args: {
  deps: Pick<HeldSessionDeps, 'sessionId' | 'plane' | 'timers'>
  crew: PodCrew
  threadId: ThreadId
  selfAgentId?: string | undefined
  step?: HostStepPort | undefined
  uploadMessageFiles?: MessageFilesUploader | undefined
  captures?: AttachmentCapture | undefined
  baseDirectoryOf?: (() => string | undefined) | undefined
}): PodMessages =>
  podMessagesOf({
    sessionId: args.deps.sessionId,
    plane: args.deps.plane,
    crew: args.crew,
    ...(args.deps.timers === undefined ? {} : { timers: args.deps.timers }),
    ...(args.selfAgentId === undefined ? {} : { selfAgentId: args.selfAgentId }),
    ...(args.step === undefined ? {} : { step: args.step }),
    ...(args.uploadMessageFiles === undefined
      ? {}
      : { uploadMessageFiles: args.uploadMessageFiles }),
    ...(args.captures === undefined ? {} : { captures: args.captures }),
    captureThreadId: args.threadId,
    ...(args.baseDirectoryOf === undefined ? {} : { baseDirectoryOf: args.baseDirectoryOf }),
  })
