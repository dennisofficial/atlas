import { randomUUID } from 'node:crypto'
import { basename, dirname, isAbsolute, join } from 'node:path'

import type { AgentFileSystemPort, ThreadId } from '@dltech/atlas-core'

const DEFAULT_FILE_MODE = 0o644

const PERMISSION_BITS = 0o777

const temporaryBeside = (path: string): string =>
  join(dirname(path), `.${basename(path)}.${randomUUID()}.atlas-partial`)

const namedTarget = (args: { error: unknown; temporary: string; path: string }): unknown => {
  if (!(args.error instanceof Error)) return args.error
  const message = args.error.message.split(args.temporary).join(args.path)
  return message === args.error.message ? args.error : new Error(message)
}

const MAX_LINK_HOPS = 40

async function resolveLinkChain(args: {
  path: string
  files: AgentFileSystemPort
  threadId?: ThreadId | undefined
  firstTarget?: string | null | undefined
}): Promise<string> {
  let current = args.path
  let pending = args.firstTarget
  for (let hop = 0; hop < MAX_LINK_HOPS; hop++) {
    const target =
      pending === undefined
        ? await args.files.readLink({ path: current, threadId: args.threadId })
        : pending
    pending = undefined
    if (target === null) return current
    current = isAbsolute(target) ? target : join(dirname(current), target)
  }
  throw new Error(`Cannot write ${args.path}: too many levels of symbolic links`)
}

export async function writeFileAtomically(args: {
  path: string
  content: string
  mode?: number | undefined
  files: AgentFileSystemPort
  threadId?: ThreadId | undefined
  parentExists?: boolean | undefined
  firstLinkTarget?: string | null | undefined
}): Promise<number> {
  const { files } = args
  const path = await resolveLinkChain({
    path: args.path,
    files,
    threadId: args.threadId,
    firstTarget: args.firstLinkTarget,
  })
  if (args.parentExists !== true) {
    await files.mkdir({ path: dirname(path), threadId: args.threadId })
  }

  const temporary = temporaryBeside(path)
  const mode = args.mode === undefined ? DEFAULT_FILE_MODE : args.mode & PERMISSION_BITS

  try {
    await files.writeFile({ path: temporary, content: args.content, mode, threadId: args.threadId })
    await files.rename({ from: temporary, to: path, threadId: args.threadId })
  } catch (error) {
    await files.removeFile({ path: temporary, threadId: args.threadId }).catch(() => undefined)
    throw namedTarget({ error, temporary, path })
  }

  return Buffer.byteLength(args.content, 'utf8')
}
