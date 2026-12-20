import { z } from 'zod'

import {
  AgentFileSystemPort,
  CallInterruptedError,
  EContentAccess,
  EPathForm,
  EPathPresence,
  EToolEffect,
  oneLine,
  ProcessPort,
  SchemaTool,
  type DeclaredPathField,
  type RevealedLines,
  type ToolOutcome,
  type ToolRun,
} from '@dltech/atlas-core'

import { nullIfMissing } from './interrupted'
import { filePathSchema, resolveToolPath } from './file-text'
import type { PathEnvironment } from './paths'
import { grepBudgetOf } from './grep-budget'
import { runPosixGrep } from './grep-fallback'
import { windowOf } from './grep-lines'
import { clampLine, pathsShownIn, renderModelText } from './grep-page'
import { runSearcher, type SearchRun } from './grep-run'
import { messageOf, ripgrepBinaryOf, ripgrepSearcher } from './grep-search'
import { missingPathReason } from './missing-path'

const DEFAULT_HEAD_LIMIT = 250
const MAXIMUM_HEAD_LIMIT = 1_000
const NO_MATCH_EXIT_CODE = 1
const MAXIMUM_COMPLAINT_LENGTH = 500
const complaintFrom = (stderr: string): string => oneLine(stderr).slice(0, MAXIMUM_COMPLAINT_LENGTH)
const VERSION_CONTROL_DIRECTORIES = ['.git', '.svn', '.hg', '.jj', '.sl'] as const
const DIRECTORIES_RIPGREP_SKIPS_BY_GITIGNORE = ['node_modules'] as const

export const grepInputSchema = z.strictObject({
  pattern: z.string().min(1),
  path: filePathSchema.optional(),
  glob: z.string().optional(),
  caseInsensitive: z.boolean().optional(),
  context: z.number().int().min(0).max(20).optional(),
  headLimit: z.number().int().min(1).max(MAXIMUM_HEAD_LIMIT).optional(),
  offset: z.number().int().min(0).optional(),
})

const descriptionOf = (followSymlinks: boolean): string =>
  [
    'Search file contents by regular expression and return the matching lines, each prefixed with its absolute path and line number.',
    'The search covers the project directory unless path names a narrower file or directory. A relative path resolves against the project directory. Use glob to narrow by file name.',
    `At most ${DEFAULT_HEAD_LIMIT} lines come back unless headLimit says otherwise. offset skips that many matches, so it is 0-based: offset ${DEFAULT_HEAD_LIMIT} starts at the next page. When more lines match, the result says so.`,
    `Version control directories are never searched. Long lines are cut short. Symbolic links are ${followSymlinks ? 'followed' : 'not followed'}.`,
  ].join(' ')

export type GrepSearchOptions = { readonly followSymlinks?: boolean }

export type GrepInput = z.output<typeof grepInputSchema>

export type GrepOutput = {
  pattern: string
  matches: readonly string[]
  paths: readonly string[]
  truncated: boolean
}

const isGrepOutput = (output: unknown): output is GrepOutput =>
  typeof output === 'object' &&
  output !== null &&
  Array.isArray((output as GrepOutput).paths) &&
  (output as GrepOutput).paths.every((path) => typeof path === 'string')

export class GrepTool extends SchemaTool<typeof grepInputSchema> {
  readonly name = 'grep'
  readonly description: string
  readonly effect = EToolEffect.Read
  override readonly isConcurrencySafe = (): boolean => true
  override readonly revealsLinesOf = ({
    output,
  }: RevealedLines<z.output<typeof grepInputSchema>>): readonly string[] =>
    isGrepOutput(output) ? output.paths : []
  readonly inputSchema = grepInputSchema
  override readonly pathFields: readonly DeclaredPathField[] = [
    {
      field: 'path',
      presence: EPathPresence.Optional,
      form: EPathForm.Absolute,
      content: EContentAccess.None,
    },
  ]

  constructor(
    private readonly processes: ProcessPort,
    private readonly files: AgentFileSystemPort,
    private readonly pathEnv: PathEnvironment | undefined = undefined,
    private readonly search: GrepSearchOptions = {},
  ) {
    super()
    this.description = descriptionOf(search.followSymlinks ?? true)
  }

  protected override async run({
    input,
    signal,
    projectDirectory,
    threadId,
  }: ToolRun<typeof grepInputSchema>): Promise<ToolOutcome> {
    const { pattern, glob, caseInsensitive, context, headLimit, offset } = input
    const rawPath = input.path
    const resolved = resolveToolPath({
      projectDirectory,
      path: rawPath ?? projectDirectory,
      env: this.pathEnv,
    })
    if (!resolved.ok) return { ok: false, reason: resolved.reason }
    const searchPath = resolved.path

    if (rawPath !== undefined) {
      const target = await this.files.stat({ path: searchPath, threadId }).catch(nullIfMissing)
      if (target === null) {
        return {
          ok: false,
          reason: await missingPathReason({
            path: searchPath,
            files: this.files,
            threadId,
            ...(resolved.anchored ? { resolvedFrom: { raw: rawPath, projectDirectory } } : {}),
          }),
        }
      }
    }
    const binary = await ripgrepBinaryOf({ processes: this.processes, threadId })
    const searcher =
      binary === null
        ? null
        : ripgrepSearcher({
            pattern,
            searchPath,
            glob,
            caseInsensitive: caseInsensitive ?? false,
            context,
            binary,
            followSymlinks: this.search.followSymlinks ?? true,
          })

    let ran: SearchRun
    const budget = grepBudgetOf()
    const runPosix = () =>
      runPosixGrep({
        pattern,
        searchPath,
        cwd: projectDirectory,
        include: glob,
        excludeSegments: [
          ...VERSION_CONTROL_DIRECTORIES,
          ...DIRECTORIES_RIPGREP_SKIPS_BY_GITIGNORE,
        ],
        caseInsensitive: caseInsensitive ?? false,
        context,
        signal,
        processes: this.processes,
        files: this.files,
        threadId,
        budget,
      })
    try {
      ran =
        searcher === null
          ? await runPosix()
          : ((await runSearcher({
              cmd: searcher.command,
              processes: this.processes,
              cwd: projectDirectory,
              signal,
              threadId,
              budget,
            })) ?? (await runPosix()))
    } catch (error) {
      if (error instanceof CallInterruptedError) throw error
      return { ok: false, reason: `could not run ${searcher?.name ?? 'grep'}: ${messageOf(error)}` }
    }

    const label = searcher?.name ?? 'grep'
    const { partial } = ran
    const from = offset ?? 0
    const page = windowOf({
      text: ran.stdout,
      offset: from,
      limit: headLimit ?? DEFAULT_HEAD_LIMIT,
      clamp: clampLine,
      dropTail: partial !== undefined,
    })

    if (partial !== undefined && page.lines.length === 0) {
      return {
        ok: false,
        reason: `Incomplete results: ${partial} before it returned a page. Narrow the pattern, glob or path and search again.`,
      }
    }

    const searchFailed = partial === undefined && ran.exitCode > NO_MATCH_EXIT_CODE
    const complaint = searchFailed ? complaintFrom(ran.stderr) : ''

    if (searchFailed && page.total === 0) {
      return {
        ok: false,
        reason: `${label} exited ${ran.exitCode}${complaint.length === 0 ? '' : `: ${complaint}`}`,
      }
    }

    return {
      ok: true,
      output: {
        pattern,
        matches: page.lines,
        paths: pathsShownIn({ window: page.lines, searchPath }),
        truncated: partial !== undefined || from + page.lines.length < page.total,
      } satisfies GrepOutput,
      modelText: renderModelText({
        window: page.lines,
        total: page.total,
        offset: from,
        complaint,
        partial,
      }),
    }
  }
}
