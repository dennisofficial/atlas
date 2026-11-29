import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'

import { rankPaths } from '@dltech/atlas-core'
import {
  CallFailureError,
  ECallFailure,
  type FilesSearchOutput,
  type SearchFilesOp,
} from '@dltech/atlas-protocol'

import { ManagedProcess } from '../../process/managed'

const EXCLUDED_SEGMENTS: ReadonlySet<string> = new Set(['.git', 'node_modules'])

const TRACKED_AND_UNTRACKED = [
  '-c',
  'core.quotepath=off',
  'ls-files',
  '--cached',
  '--others',
  '--exclude-standard',
  '-z',
] as const

const IGNORED_ENTRIES = [
  '-c',
  'core.quotepath=off',
  'ls-files',
  '--others',
  '--ignored',
  '--exclude-standard',
  '--directory',
  '-z',
] as const

type Env = Record<string, string | undefined>

const isCandidate = (path: string): boolean =>
  !path.split('/').some((segment) => EXCLUDED_SEGMENTS.has(segment))

const cancelled = (): CallFailureError =>
  new CallFailureError({ code: ECallFailure.Internal, message: 'searchFiles cancelled' })

const gitLines = async (args: {
  cwd: string
  argv: readonly string[]
  env: Env
  signal: AbortSignal
}): Promise<string[]> => {
  const chunks: Buffer[] = []
  const child = ManagedProcess.spawn({
    cmd: ['git', '-C', args.cwd, ...args.argv],
    env: { ...args.env, GIT_OPTIONAL_LOCKS: '0' },
    onStdout: (bytes) => chunks.push(Buffer.from(bytes)),
    onStderr: () => undefined,
  })
  const handleAbort = (): void => child.kill()
  args.signal.addEventListener('abort', handleAbort, { once: true })
  try {
    const exit = await child.exit()
    if (args.signal.aborted) throw cancelled()
    if (exit.exitCode !== 0) {
      throw new CallFailureError({
        code: ECallFailure.Internal,
        message: `git ls-files failed (exit ${String(exit.exitCode ?? exit.signal)})`,
      })
    }
    return Buffer.concat(chunks)
      .toString('utf8')
      .split('\0')
      .filter((entry) => entry !== '')
  } finally {
    args.signal.removeEventListener('abort', handleAbort)
  }
}

const gitPaths = async (args: {
  cwd: string
  env: Env
  signal: AbortSignal
}): Promise<string[]> => {
  const listed = await gitLines({ ...args, argv: TRACKED_AND_UNTRACKED })
  const ignored = await gitLines({ ...args, argv: IGNORED_ENTRIES })
  const ignoredFiles = ignored.filter((entry) => !entry.endsWith('/'))
  return [...new Set([...listed, ...ignoredFiles])]
}

const walkedPaths = async (args: { cwd: string; signal: AbortSignal }): Promise<string[]> => {
  const found: string[] = []
  const pending = ['']
  while (pending.length > 0) {
    if (args.signal.aborted) throw cancelled()
    const directory = pending.pop() ?? ''
    const entries = await readdir(join(args.cwd, directory), { withFileTypes: true }).catch(
      () => [],
    )
    for (const entry of entries) {
      if (EXCLUDED_SEGMENTS.has(entry.name)) continue
      const path = directory === '' ? entry.name : `${directory}/${entry.name}`
      if (entry.isDirectory()) pending.push(path)
      else found.push(path)
    }
  }
  return found
}

const candidatePaths = async (args: {
  cwd: string
  env: Env
  signal: AbortSignal
}): Promise<string[]> => {
  try {
    return await gitPaths(args)
  } catch (error) {
    if (args.signal.aborted) throw error
    return await walkedPaths(args)
  }
}

export const searchFiles = async (args: {
  op: SearchFilesOp
  env: Env
  signal: AbortSignal
}): Promise<FilesSearchOutput> => {
  const { op } = args
  await stat(op.cwd)
  const candidates = await candidatePaths({ cwd: op.cwd, env: args.env, signal: args.signal })
  const { matches, truncated } = rankPaths({
    query: op.query,
    paths: candidates.filter(isCandidate),
    limit: op.limit,
  })
  return { paths: matches.map(({ path, positions }) => ({ path, positions })), truncated }
}
