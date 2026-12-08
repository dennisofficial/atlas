import {
  EContextFileKind,
  toCallId,
  toEventId,
  toRunId,
  toThreadId,
  type IdPort,
} from '@dltech/atlas-core'
import { FakeContextContentStore } from '@dltech/atlas-control/testing'

import type { AppendArgs, SessionRecord } from '../../record/record-adapter'
import { ContextRestoreGate } from '../context-restore-gate'
import { bytesOf, type ContextRig, NOW, ROOT, settle, SESSION } from './context-mirror-rig'

export type { ContextRig }

export const FILES: Record<string, string> = {
  'plan.md': '# the plan\n',
  'sections/01-auth.md': 'the auth section',
  'evidence/run.log': 'ok',
}

export const REPLACED_AT = '2026-12-08T10:00:00.000Z'

export const THREAD = toThreadId('thread-1')

const ids: IdPort = {
  nextThreadId: () => toThreadId('thread-next'),
  nextRunId: () => toRunId('run-next'),
  nextEventId: () => toEventId('event-next'),
  nextCallId: () => toCallId('call-next'),
} as IdPort

export const commitFiles = async (args: {
  context: ContextRig
  sessionId: string
  files: Record<string, string>
}): Promise<Record<string, string>> => {
  const digests: Record<string, string> = {}
  for (const [path, text] of Object.entries(args.files)) {
    const bytes = bytesOf(text)
    const digest = FakeContextContentStore.hashOf(bytes)
    digests[path] = digest
    await args.context.content.put({ hash: digest, bytes })
    await args.context.plane.commitContextFile({
      sessionId: args.sessionId,
      write: {
        path,
        digest,
        size: bytes.byteLength,
        mime: 'text/markdown',
        kind: EContextFileKind.Text,
        mtimeMs: NOW - 1,
      },
      content: args.context.content,
    })
  }
  return digests
}

export const createSession = (args: { context: ContextRig; sessionId: string }) =>
  args.context.plane.createSession({
    sessionId: args.sessionId,
    userId: 'user-1',
    projectId: 'project-1',
    mainThreadId: `thread-${args.sessionId}`,
  })

export const replaced = async (
  context: ContextRig,
  files: Record<string, string> = FILES,
): Promise<Record<string, string>> => {
  await createSession({ context, sessionId: SESSION })
  const digests = await commitFiles({ context, sessionId: SESSION, files })
  await context.plane.markContextRestorePending({ sessionId: SESSION, at: REPLACED_AT })
  return digests
}

export const gateOf = (args: {
  context: ContextRig
  sessionId?: string
  stopped?: () => boolean
}) =>
  new ContextRestoreGate({
    deps: {
      plane: args.context.plane,
      sessionId: args.sessionId ?? SESSION,
      contextMirror: { content: args.context.content, contextDir: () => ROOT },
      log: undefined,
      ids,
    },
    runtime: () => ({ remoteCalls: args.context.calls }),
    stopped: args.stopped ?? (() => false),
  })

export const recordingTarget = () => {
  const appended: AppendArgs[] = []
  const record = {
    append: async (append: AppendArgs) => {
      appended.push(append)
      return []
    },
  } as unknown as SessionRecord
  return { appended, target: { record, threadId: THREAD } }
}

export const textAt = (args: { context: ContextRig; path: string }): string | undefined => {
  const file = args.context.fs.files.get(`${ROOT}/${args.path}`)
  return file === undefined ? undefined : new TextDecoder().decode(file.bytes)
}

export const isOpen = async (gate: ContextRestoreGate): Promise<boolean> => {
  let open = false
  void gate.opened().then(() => {
    open = true
  })
  await settle(10)
  return open
}

export const countMarkerReads = (context: ContextRig): { reads: number } => {
  const counter = { reads: 0 }
  const read = context.plane.readContextRestorePending.bind(context.plane)
  context.plane.readContextRestorePending = (params) => {
    counter.reads += 1
    return read(params)
  }
  return counter
}
