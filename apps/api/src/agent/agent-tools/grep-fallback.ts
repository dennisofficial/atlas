import type { AgentFileSystemPort, ProcessPort, ThreadId } from '@dltech/atlas-core'

import type { GrepBudget } from './grep-budget'
import { interruptedGrep, runSearcher, timedOutSearch, type SearchRun } from './grep-run'
import { nullIfMissing } from './interrupted'

const FILES_PER_GREP_BATCH = 128
const NO_MATCH_EXIT_CODE = 1
const ERROR_EXIT_CODE = 2

export type SearchResult = SearchRun

export type FallbackSearch = {
  pattern: string
  searchPath: string
  cwd: string
  include: string | undefined
  excludeSegments: readonly string[]
  caseInsensitive: boolean
  context: number | undefined
  signal: AbortSignal
  processes: ProcessPort
  files: AgentFileSystemPort
  threadId: ThreadId
  budget: GrepBudget
}

function grepFlags(args: FallbackSearch): string[] {
  return [
    '-n',
    '-I',
    '-E',
    ...(args.caseInsensitive ? ['-i'] : []),
    ...(args.context === undefined ? [] : ['-C', String(args.context)]),
    '-e',
    args.pattern,
  ]
}

async function candidatesOf(args: FallbackSearch): Promise<readonly string[]> {
  const target = await args.files
    .stat({ path: args.searchPath, threadId: args.threadId })
    .catch(nullIfMissing)
  if (target?.isFile()) return [args.searchPath]

  const include = args.include === undefined ? null : new Bun.Glob(`**/${args.include}`)
  const files = await args.files.glob({
    pattern: '**/*',
    cwd: args.searchPath,
    dot: true,
    signal: args.signal,
    threadId: args.threadId,
  })
  return files.filter((path) => {
    const relative = path.slice(args.searchPath.length + 1)
    if (relative.split('/').some((part) => args.excludeSegments.includes(part))) return false
    return include === null || include.match(relative)
  })
}

export async function runPosixGrep(args: FallbackSearch): Promise<SearchResult> {
  if (args.signal.aborted) throw interruptedGrep()
  const remaining = args.budget.deadlineAt - Date.now()
  if (remaining <= 0) return timedOutSearch()
  const deadline = AbortSignal.timeout(remaining)
  const signal = AbortSignal.any([args.signal, deadline])
  const files = await candidatesOf({ ...args, signal }).catch((error: unknown) => {
    if (deadline.aborted) return []
    throw error
  })
  if (args.signal.aborted) throw interruptedGrep()
  if (deadline.aborted) return timedOutSearch()

  const result: SearchRun = { stdout: '', stderr: '', exitCode: NO_MATCH_EXIT_CODE }
  for (let i = 0; i < files.length; i += FILES_PER_GREP_BATCH) {
    const batch = files.slice(i, i + FILES_PER_GREP_BATCH)
    const run = await runSearcher({
      ...args,
      cmd: ['grep', '-H', ...grepFlags(args), '--', ...batch],
    })
    if (run === undefined) throw new Error('could not spawn grep')
    result.stdout += run.stdout
    if (run.partial !== undefined) return { ...result, partial: run.partial }
    if (run.exitCode > NO_MATCH_EXIT_CODE) {
      result.exitCode = ERROR_EXIT_CODE
      result.stderr += run.stderr
    } else if (run.exitCode === 0 && result.exitCode === NO_MATCH_EXIT_CODE) {
      result.exitCode = 0
    }
  }
  return result
}
