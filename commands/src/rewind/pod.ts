import type { CommandCheckpoints, CommandHandler } from '@dltech/atlas-commands'
import {
  ERewindScope,
  REFUSAL_NO_CODE_CHECKPOINT,
  checkpointForRewind,
  rewindBackupRefOf,
  type RewoundCode,
} from '@dltech/atlas-core'

import { rewindArgs, rewindTargetOf } from './spec'

type CodeRewind = { ok: true; code?: RewoundCode | undefined } | { ok: false; reason: string }

const codeRewindOf = async (args: {
  checkpoints: CommandCheckpoints | undefined
  threadId: string | undefined
  toSeq: number
  inboxId: number
}): Promise<CodeRewind> => {
  const { checkpoints, threadId, toSeq, inboxId } = args
  if (checkpoints === undefined || threadId === undefined) {
    return { ok: false, reason: REFUSAL_NO_CODE_CHECKPOINT }
  }
  const checkpointRef = checkpointForRewind({
    refs: await checkpoints.list(),
    threadId,
    messageSeq: toSeq,
  })
  if (checkpointRef === undefined) return { ok: false, reason: REFUSAL_NO_CODE_CHECKPOINT }
  const backupRef = rewindBackupRefOf({ threadId, inboxId })
  const restored = await checkpoints.restore({ ref: checkpointRef, backupRef })
  if (!restored.ok) return { ok: false, reason: restored.reason }
  return { ok: true, code: { checkpointRef, backupRef } }
}

export const rewindHandler: CommandHandler<unknown> = async ({
  args,
  inboxId,
  visibleEvents,
  append,
  log,
  checkpoints,
  mainThreadId,
}) => {
  const parsed = rewindArgs.safeParse(args)
  if (!parsed.success) return { kind: 'refused', reason: parsed.error.message }
  const { toSeq, scope } = parsed.data
  const target = rewindTargetOf({ events: visibleEvents(), toSeq })
  if (!target.allowed) return { kind: 'refused', reason: target.reason }
  const code =
    scope === ERewindScope.CodeAndChat
      ? await codeRewindOf({ checkpoints, threadId: mainThreadId, toSeq, inboxId })
      : { ok: true as const }
  if (!code.ok) return { kind: 'refused', reason: code.reason }
  await append([
    {
      type: 'history-rewound',
      toSeq: toSeq - 1,
      draft: target.draft,
      inboxId,
      ...(code.code === undefined ? {} : { code: code.code }),
    },
  ])
  log(
    code.code === undefined
      ? `rewound to before seq ${toSeq}`
      : `rewound to before seq ${toSeq}, code from ${code.code.checkpointRef}, backup at ${code.code.backupRef}`,
  )
  return { kind: 'done' }
}
