import {
  agentDisplayName,
  attachmentsOf,
  type Attachment,
  type SaidUpload,
} from '@dltech/atlas-core'
import type { ControlPlane } from '@dltech/atlas-control'
import type { HeldSessionDeps } from './held-session-deps'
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
    const attachments =
      sending === undefined ? undefined : await attachmentsFor({ source, files: sending, ...keyed })
    if (attachments !== undefined && 'refused' in attachments) return attachments
    if (to === PARENT_ADDRESS)
      return await parentOf({ source, text, ...keyed, ...attachedOf(attachments) })
    return await peerOf({ source, to, text, ...keyed, ...attachedOf(attachments) })
  },
})

export const heldMessagesOf = (args: {
  deps: Pick<HeldSessionDeps, 'sessionId' | 'plane'>
  crew: PodCrew
  selfAgentId?: string | undefined
  step?: HostStepPort | undefined
  uploadMessageFiles?: MessageFilesUploader | undefined
}): PodMessages =>
  podMessagesOf({
    sessionId: args.deps.sessionId,
    plane: args.deps.plane,
    crew: args.crew,
    ...(args.selfAgentId === undefined ? {} : { selfAgentId: args.selfAgentId }),
    ...(args.step === undefined ? {} : { step: args.step }),
    ...(args.uploadMessageFiles === undefined
      ? {}
      : { uploadMessageFiles: args.uploadMessageFiles }),
  })
