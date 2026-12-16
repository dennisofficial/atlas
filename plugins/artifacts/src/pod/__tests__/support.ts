import { createHash } from 'node:crypto'

import { interruptedByRestartMessage, toThreadId } from '@dltech/atlas-core'
import {
  EMPTY_ANALYTICS,
  EMPTY_CLASSIFIER,
  EMPTY_CREW,
  EMPTY_MESSAGES,
  EMPTY_POD_RESOURCES,
  EMPTY_SESSIONS,
  EMPTY_WORKTREES,
  hostViewsOf,
  type PluginPodContext,
} from '@dltech/atlas-plugin-sdk'
import { podControlStub, podLogOf } from '@dltech/atlas-plugin-sdk/testing'
import {
  CallFailureError,
  ECallFailure,
  ECallStatus,
  EExecOutcome,
  type CallOp,
  type CallResult,
} from '@dltech/atlas-protocol'
import { MemoryFileSystem } from '@dltech/atlas-protocol/testing'

import { artifactsPod } from '..'
import { fakeArtifacts, type FakeArtifacts } from './fake-artifacts'

export type ExecAnswer = {
  exitCode?: number | undefined
  output?: string | undefined
  files?: Record<string, string> | undefined
}

const PREVIEW_JPEG_BYTES = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46])

export type RigOptions = {
  artifacts?: FakeArtifacts | undefined
  fs?: MemoryFileSystem | undefined
  git?: boolean | undefined
  gitPaths?: readonly string[] | undefined
  downloads?: Record<string, string> | undefined
  commands?: Record<string, ExecAnswer> | undefined
  interrupted?: readonly string[] | undefined
  previewFails?: boolean | undefined
}

export type Rig = {
  ctx: PluginPodContext
  fs: MemoryFileSystem
  artifacts: FakeArtifacts
  calls: CallOp[]
}

const sha256Of = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex')

const filesUnder = (args: { fs: MemoryFileSystem; cwd: string }): readonly string[] => {
  const directory = args.fs.exists({ path: args.cwd })
    ? args.fs.readDirectory({ path: args.cwd })
    : []
  const found: string[] = []
  for (const entry of directory) {
    const path = `${args.cwd}/${entry.name}`
    if (entry.isDirectory) found.push(...filesUnder({ fs: args.fs, cwd: path }))
    if (entry.isFile) found.push(path)
  }
  return found
}

const failed = (message: string): CallResult => ({
  status: ECallStatus.Failed,
  op: 'stat',
  error: { code: ECallFailure.NotFound, message },
})

export const rig = (options: RigOptions = {}): Rig => {
  const fs = options.fs ?? new MemoryFileSystem()
  const artifacts = options.artifacts ?? fakeArtifacts()
  const calls: CallOp[] = []

  const execAnswer = (args: { command: string; cwd: string }): ExecAnswer => {
    const scripted = options.commands?.[args.command]
    if (scripted !== undefined) return scripted
    if (args.command === 'git rev-parse --is-inside-work-tree') {
      return options.git === true
        ? { exitCode: 0, output: 'true\n' }
        : { exitCode: 128, output: '' }
    }
    if (args.command === 'git ls-files --cached --others --exclude-standard -z') {
      return { exitCode: 0, output: (options.gitPaths ?? []).map((path) => `${path}\0`).join('') }
    }
    if (args.command === 'find . -type f -print0') {
      const found = filesUnder({ fs, cwd: args.cwd })
      const relative = found.map((path) => `./${path.slice(args.cwd.length + 1)}`)
      return { exitCode: 0, output: relative.map((path) => `${path}\0`).join('') }
    }
    const preview = /^node '([^']*preview\.js)' '([^']+)' '([^']+)'$/.exec(args.command)
    if (preview?.[3] !== undefined) {
      if (options.previewFails === true) return { exitCode: 1, output: 'preview failed\n' }
      const target = preview[3]
      fs.mkdir({ path: target.slice(0, target.lastIndexOf('/')) })
      fs.writeFile({ path: target, content: PREVIEW_JPEG_BYTES })
      return { exitCode: 0, output: '' }
    }
    const download = /^curl -fsS -o '([^']+)' '([^']+)'$/.exec(args.command)
    if (download?.[1] !== undefined && download[2] !== undefined) {
      const content = options.downloads?.[download[2]]
      if (content === undefined) return { exitCode: 22, output: '' }
      fs.writeFile({ path: download[1], content: new TextEncoder().encode(content) })
      return { exitCode: 0, output: '' }
    }
    return { exitCode: 0, output: '' }
  }

  const call = async (
    op: CallOp,
    callOptions?: { signal?: AbortSignal; onOutput?(bytes: Uint8Array): void },
  ): Promise<CallResult> => {
    calls.push(op)
    if (options.interrupted?.includes(op.op) === true) {
      return {
        status: ECallStatus.Failed,
        op: op.op,
        error: { code: ECallFailure.Interrupted, message: interruptedByRestartMessage(op.op) },
      } as CallResult
    }
    try {
      switch (op.op) {
        case 'stat':
          return { status: ECallStatus.Ok, op: 'stat', value: fs.stat({ path: op.path }) }
        case 'readFile':
          return {
            status: ECallStatus.Ok,
            op: 'readFile',
            value: new TextDecoder().decode(fs.readBytes({ path: op.path })),
          }
        case 'writeFile': {
          const bytes =
            op.encoding === 'base64'
              ? new Uint8Array(Buffer.from(op.content, 'base64'))
              : new TextEncoder().encode(op.content)
          fs.writeFile({ path: op.path, content: bytes })
          return { status: ECallStatus.Ok, op: 'writeFile', value: null }
        }
        case 'mkdir':
          fs.mkdir({ path: op.path })
          return { status: ECallStatus.Ok, op: 'mkdir', value: null }
        case 'remove':
          fs.remove({ path: op.path })
          return { status: ECallStatus.Ok, op: 'remove', value: null }
        case 'readDirectory':
          return {
            status: ECallStatus.Ok,
            op: 'readDirectory',
            value: fs.readDirectory({ path: op.path }),
          }
        case 'digestFile': {
          const bytes = fs.readBytes({ path: op.path })
          return {
            status: ECallStatus.Ok,
            op: 'digestFile',
            value: {
              sha256: sha256Of(bytes),
              size: bytes.byteLength,
              head: Buffer.from(bytes.slice(0, 8192)).toString('base64'),
            },
          }
        }
        case 'putFile': {
          const bytes = fs.readBytes({ path: op.path })
          if (bytes.byteLength !== op.size) {
            return failed(`putFile sent ${bytes.byteLength} bytes, expected ${op.size}`)
          }
          artifacts.uploads.set(op.url, bytes)
          return {
            status: ECallStatus.Ok,
            op: 'putFile',
            value: { sha256: sha256Of(bytes), size: bytes.byteLength },
          }
        }
        case 'exec': {
          const command = op.argv[2] ?? ''
          const answer = execAnswer({ command, cwd: op.cwd ?? '' })
          for (const [path, content] of Object.entries(answer.files ?? {})) {
            const target = path.startsWith('/') ? path : `${op.cwd ?? ''}/${path}`
            fs.mkdir({ path: target.slice(0, target.lastIndexOf('/')) })
            fs.writeFile({ path: target, content: new TextEncoder().encode(content) })
          }
          const bytes = new TextEncoder().encode(answer.output ?? '')
          if (bytes.byteLength > 0) callOptions?.onOutput?.(bytes)
          return {
            status: ECallStatus.Ok,
            op: 'exec',
            value: {
              exitCode: answer.exitCode ?? 0,
              signal: null,
              outcome: EExecOutcome.Exited,
              outputBytes: bytes.byteLength,
            },
          }
        }
        default:
          throw new CallFailureError({
            code: ECallFailure.InvalidInput,
            message: `this rig does not answer ${op.op}`,
          })
      }
    } catch (error) {
      if (error instanceof CallFailureError) {
        return { status: ECallStatus.Failed, op: op.op, error: error.failure } as CallResult
      }
      const message = error instanceof Error ? error.message : String(error)
      return {
        status: ECallStatus.Failed,
        op: op.op,
        error: { code: ECallFailure.NotFound, message },
      } as CallResult
    }
  }

  const ctx: PluginPodContext = {
    sessionId: 's1',
    control: { ...podControlStub, artifacts: artifacts.port },
    resources: EMPTY_POD_RESOURCES,
    crew: EMPTY_CREW,
    messages: EMPTY_MESSAGES,
    classifier: EMPTY_CLASSIFIER,
    analytics: EMPTY_ANALYTICS,
    sessions: EMPTY_SESSIONS,
    worktrees: EMPTY_WORKTREES,
    append: async () => undefined,
    notify: async () => undefined,
    ...podLogOf({ views: hostViewsOf({ hostViews: [], resources: [] }), events: () => [] }),
    call,
    live: () => undefined,
    onDaemonEvent: () => () => undefined,
    log: () => undefined,
  }

  return { ctx, fs, artifacts, calls }
}

export const invoke = async (args: {
  rig: Rig
  name: string
  input: unknown
  projectDirectory?: string
  homeDirectory?: string
}) => {
  const tool = artifactsPod.tools?.(args.rig.ctx).find((candidate) => candidate.name === args.name)
  if (tool === undefined) throw new Error(`no tool ${args.name}`)
  return tool.invoke({
    input: args.input,
    signal: new AbortController().signal,
    idempotencyKey: 'k',
    projectDirectory: args.projectDirectory ?? '/atlas/workspaces/repo',
    ...(args.homeDirectory === undefined ? {} : { homeDirectory: args.homeDirectory }),
    threadId: toThreadId('t1'),
  })
}

export const textOf = (outcome: { ok: boolean; modelText?: string; reason?: string }): string =>
  outcome.ok ? (outcome.modelText ?? '') : (outcome.reason ?? '')

export const writeFile = (args: { fs: MemoryFileSystem; path: string; content: string }): void => {
  const segments = args.path.split('/')
  for (let index = 2; index < segments.length; index++) {
    args.fs.mkdir({ path: segments.slice(0, index).join('/') })
  }
  args.fs.writeFile({ path: args.path, content: new TextEncoder().encode(args.content) })
}
