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

export const WALK_ENTRY_LIMIT = 50_000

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

type Candidates = { paths: string[]; capped: boolean }

const walkedPaths = async (args: {
  cwd: string
  signal: AbortSignal
  entryLimit: number
}): Promise<Candidates> => {
  const found: string[] = []
  const pending = ['']
  let visited = 0
  for (let next = 0; next < pending.length; next += 1) {
    if (args.signal.aborted) throw cancelled()
    const directory = pending[next] ?? ''
    const entries = await readdir(join(args.cwd, directory), { withFileTypes: true }).catch(
      () => [],
    )
    for (const entry of entries) {
      if (visited >= args.entryLimit) return { paths: found, capped: true }
      visited += 1
      if (EXCLUDED_SEGMENTS.has(entry.name)) continue
      const path = directory === '' ? entry.name : `${directory}/${entry.name}`
      if (entry.isDirectory()) pending.push(path)
      else found.push(path)
    }
  }
  return { paths: found, capped: false }
}

const candidatePaths = async (args: {
  cwd: string
  env: Env
  signal: AbortSignal
  walkEntryLimit: number
}): Promise<Candidates> => {
  try {
    return { paths: await gitPaths(args), capped: false }
  } catch (error) {
    if (args.signal.aborted) throw error
    return await walkedPaths({
      cwd: args.cwd,
      signal: args.signal,
      entryLimit: args.walkEntryLimit,
    })
  }
}

export const searchFiles = async (args: {
  op: SearchFilesOp
  env: Env
  signal: AbortSignal
  walkEntryLimit?: number
}): Promise<FilesSearchOutput> => {
  const { op } = args
  await stat(op.cwd)
  const candidates = await candidatePaths({
    cwd: op.cwd,
    env: args.env,
    signal: args.signal,
    walkEntryLimit: args.walkEntryLimit ?? WALK_ENTRY_LIMIT,
  })
  const { matches, truncated } = rankPaths({
    query: op.query,
    paths: candidates.paths.filter(isCandidate),
    limit: op.limit,
  })
  return {
    paths: matches.map(({ path, positions }) => ({ path, positions })),
    truncated: truncated || candidates.capped,
  }
}
