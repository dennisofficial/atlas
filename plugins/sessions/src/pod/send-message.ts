import {
  EContentAccess,
  EPathForm,
  EPathPresence,
  EToolEffect,
  MAX_MESSAGE_UPLOADS,
  SchemaTool,
  resolveAgainst,
  type ActiveWorktree,
  type DeclaredPathField,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'
import type { MessageSent, PluginPodContext } from '@dltech/atlas-plugin-sdk'
import { z } from 'zod'

import { sessionsRefusal } from './outcome'

const inputSchema = z.strictObject({
  to: z.string().min(1),
  text: z.string().min(1),
  files: z.array(z.string().min(1)).max(MAX_MESSAGE_UPLOADS).optional(),
})

const description = [
  'Send a plain message to another agent or session.',
  '`to` is an id from agent_spawn, spawn_teammate, spawn_session, agent_list, list_sessions or list_teammates, or "parent" for whoever started you.',
  '`files` names files of this sandbox to send with it, text or binary such as screenshots.',
  'Their bytes are stored before the message is delivered, so the receiver keeps them after this sandbox is archived or removed.',
  'The message wakes the receiver.',
  'Send one only when the receiver must act on it or asked for it.',
  'Send no acknowledgement, thanks or progress update: each one costs the receiver a turn.',
  "A sub-agent's final answer reaches its parent on its own when it ends, so do not also send it.",
  'It cannot reach the operator: answer the operator in your turn.',
].join(' ')

type Delivered = Extract<MessageSent, { delivered: true }>

const recipientOf = (sent: Delivered): string =>
  sent.name === undefined ? sent.to : `${sent.name} (${sent.to})`

const absoluteFilesOf = ({
  files,
  projectDirectory,
  activeWorktree,
}: {
  files: readonly string[] | undefined
  projectDirectory: string
  activeWorktree: ActiveWorktree | undefined
}): readonly string[] | undefined => {
  if (files === undefined) return undefined
  const base = activeWorktree?.path ?? projectDirectory
  return files.map((file) => resolveAgainst({ base, path: file }))
}

const filesTextOf = (files: readonly string[] | undefined): string => {
  if (files === undefined || files.length === 0) return ''
  return files.length === 1 ? ' It carries 1 file.' : ` It carries ${files.length} files.`
}

const modelTextOf = (args: { sent: Delivered; files: readonly string[] | undefined }): string => {
  const { sent, files } = args
  const note = filesTextOf(files)
  return sent.queued
    ? `Sent to ${recipientOf(sent)}.${note} It is busy, so it reads the message after its current step.`
    : `Sent to ${recipientOf(sent)}.${note}`
}

export class SendMessageTool extends SchemaTool<typeof inputSchema> {
  readonly name = 'send_message'
  readonly description = description
  readonly effect = EToolEffect.Write
  readonly inputSchema = inputSchema
  override readonly pathFields: readonly DeclaredPathField[] = [
    {
      field: 'files',
      presence: EPathPresence.Optional,
      form: EPathForm.Absolute,
      content: EContentAccess.Reads,
    },
  ]

  constructor(private readonly ctx: PluginPodContext) {
    super()
  }

  protected override async run({
    input,
    projectDirectory,
    activeWorktree,
  }: ToolRun<typeof inputSchema>): Promise<ToolOutcome> {
    const files = absoluteFilesOf({
      files: input.files,
      projectDirectory,
      activeWorktree,
    })
    try {
      const sent = await this.ctx.messages.send({
        to: input.to,
        text: input.text,
        ...(files === undefined ? {} : { files }),
      })
      if ('refused' in sent) return { ok: false, reason: sent.refused }
      return {
        ok: true,
        output: {
          to: sent.to,
          ...(sent.name === undefined ? {} : { name: sent.name }),
          queued: sent.queued,
          ...(files === undefined ? {} : { files: files.length }),
        },
        modelText: modelTextOf({ sent, files }),
      }
    } catch (error) {
      return sessionsRefusal(error)
    }
  }
}
