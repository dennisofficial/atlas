export enum ERewindScope {
  ChatOnly = 'chat-only',
  CodeAndChat = 'code-and-chat',
}

export const REWIND_SCOPE_LABELS: Readonly<Record<ERewindScope, string>> = {
  [ERewindScope.CodeAndChat]: 'Rewind code and chat',
  [ERewindScope.ChatOnly]: 'Rewind chat only',
}

export const REWIND_SCOPES_IN_ORDER: readonly ERewindScope[] = [
  ERewindScope.CodeAndChat,
  ERewindScope.ChatOnly,
]

export const CHECKPOINT_REF_ROOT = 'refs/atlas/checkpoints'

export const REWIND_BACKUP_REF_ROOT = 'refs/atlas/rewind-backups'

export const CHECKPOINTS_KEPT_PER_THREAD = 50

export const REFUSAL_NO_CODE_CHECKPOINT =
  'No code checkpoint covers this message. Rewind the chat only, or pick a later message'

export const checkpointRefPrefixOf = (threadId: string): string =>
  `${CHECKPOINT_REF_ROOT}/${threadId}/`

export const checkpointRefOf = (args: { threadId: string; seq: number }): string =>
  `${checkpointRefPrefixOf(args.threadId)}${String(args.seq)}`

export const rewindBackupRefOf = (args: { threadId: string; inboxId: number }): string =>
  `${REWIND_BACKUP_REF_ROOT}/${args.threadId}/${String(args.inboxId)}`

export const refPrefixOf = (ref: string): string => ref.slice(0, ref.lastIndexOf('/') + 1)

const ordinalOf = (args: { ref: string; prefix: string }): number | undefined => {
  if (!args.ref.startsWith(args.prefix)) return undefined
  const tail = args.ref.slice(args.prefix.length)
  if (!/^\d+$/.test(tail)) return undefined
  return Number(tail)
}

type Numbered = { ref: string; ordinal: number }

const numberedOf = (args: { refs: readonly string[]; prefix: string }): Numbered[] =>
  args.refs.flatMap((ref) => {
    const ordinal = ordinalOf({ ref, prefix: args.prefix })
    return ordinal === undefined ? [] : [{ ref, ordinal }]
  })

export const checkpointForRewind = (args: {
  refs: readonly string[]
  threadId: string
  messageSeq: number
}): string | undefined => {
  const prefix = checkpointRefPrefixOf(args.threadId)
  const before = numberedOf({ refs: args.refs, prefix }).filter(
    (entry) => entry.ordinal < args.messageSeq,
  )
  if (before.length === 0) return undefined
  return before.reduce((latest, entry) => (entry.ordinal > latest.ordinal ? entry : latest)).ref
}

export const prunedRefsOf = (args: {
  refs: readonly string[]
  prefix: string
  keep: number
}): string[] =>
  numberedOf({ refs: args.refs, prefix: args.prefix })
    .sort((left, right) => right.ordinal - left.ordinal)
    .slice(Math.max(0, args.keep))
    .map((entry) => entry.ref)
