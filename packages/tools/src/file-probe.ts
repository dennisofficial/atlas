import {
  CallInterruptedError,
  type AgentFileSystemPort,
  type FileStat,
  type ThreadId,
} from '@dltech/atlas-core'

import { nullIfMissing } from './interrupted'

export type FileProbe = {
  readonly stats: FileStat | null
  readonly linkTarget: string | null
}

export type FileReadAttempt =
  | { readonly ok: true; readonly content: string }
  | { readonly ok: false; readonly error: unknown }

export type ContentProbe = FileProbe & { readonly read: FileReadAttempt }

type ProbeArgs = {
  path: string
  files: AgentFileSystemPort
  threadId: ThreadId
}

const readAttempt = async (args: ProbeArgs): Promise<FileReadAttempt> => {
  try {
    const content = await args.files.readFile({ path: args.path, threadId: args.threadId })
    return { ok: true, content }
  } catch (error) {
    if (error instanceof CallInterruptedError) throw error
    return { ok: false, error }
  }
}

const statOrNull = async (args: ProbeArgs): Promise<FileStat | null> =>
  await args.files.stat({ path: args.path, threadId: args.threadId }).catch(nullIfMissing)

const linkOrNull = async (args: ProbeArgs): Promise<string | null> =>
  await args.files.readLink({ path: args.path, threadId: args.threadId })

export async function probeFileEntry(args: ProbeArgs): Promise<FileProbe> {
  const [stats, linkTarget] = await Promise.all([statOrNull(args), linkOrNull(args)])
  return { stats, linkTarget }
}

export async function probeFileContent(args: ProbeArgs): Promise<ContentProbe> {
  const [stats, linkTarget, read] = await Promise.all([
    statOrNull(args),
    linkOrNull(args),
    readAttempt(args),
  ])
  return { stats, linkTarget, read }
}

export const requireFileContent = (probe: ContentProbe): string => {
  if (!probe.read.ok) throw probe.read.error
  return probe.read.content
}
