import { probeFileContent, type ContentProbe } from '@dltech/atlas-tools/file-probe'
import { toLf } from '@dltech/atlas-tools/file-text'
import { renderUnifiedDiff } from '@dltech/atlas-tools/unified-diff'
import type { WriteOutput } from '@dltech/atlas-tools/write'
import { toThreadId } from '@dltech/atlas-core'

import type { AgentFileSystemAdapter } from '../sandbox/ports/agent-files'

export type SdkWriteOutput = WriteOutput & { diff: string }

type WriteInput = { path?: unknown; content?: unknown }

const previousContentOf = async (args: {
  files: AgentFileSystemAdapter
  path: string
}): Promise<string | null> => {
  const probe: ContentProbe = await probeFileContent({
    path: args.path,
    files: args.files,
    threadId: toThreadId('main'),
  })
  if (probe.stats === null || !probe.read.ok) return null
  return toLf(probe.read.content)
}

const pathOf = (input: unknown): string | undefined => {
  const value = input as WriteInput
  return typeof value.path === 'string' ? value.path : undefined
}

const contentOf = (input: unknown): string | undefined => {
  const value = input as WriteInput
  return typeof value.content === 'string' ? value.content : undefined
}

/** Run the write tool and add the diff a page draws, without changing the text the model reads. */
export const withWriteDiff = async (args: {
  files: AgentFileSystemAdapter
  input: unknown
  run: () => Promise<WriteOutput>
}): Promise<SdkWriteOutput> => {
  const requested = pathOf(args.input)
  const content = contentOf(args.input)
  const path = requested === undefined ? undefined : args.files.assertInside(requested, 'read')
  const previous = path === undefined ? null : await previousContentOf({ files: args.files, path })
  const output = await args.run()
  return {
    ...output,
    diff: renderUnifiedDiff({
      path: output.path,
      oldContent: previous,
      newContent: toLf(content ?? ''),
    }),
  }
}
