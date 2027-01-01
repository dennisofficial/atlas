import {
  AgentFileSystemPort,
  EContentAccess,
  EPathForm,
  EPathPresence,
  EToolEffect,
  imageMediaType,
  nativeFileMediaType,
  SchemaTool,
  type DeclaredPathField,
  type ToolOutcome,
  type ToolRun,
  type WholeFileClaim,
} from '@dltech/atlas-core'
import { z } from 'zod'

import { nullIfMissing } from './interrupted'
import { resolveToolPath } from './file-text'
import { readInputSchema } from './inputs'
import { missingPathReason } from './missing-path'
import { readFile } from './read-file'
import { readImage, type ImageReadOutput } from './read-image'
import {
  EScan,
  EStop,
  MAX_LINE_CHARS,
  noticeFor,
  READ_WINDOW_BYTES,
  scanLines,
  tooFarReason,
} from './read-lines'
import type { FileReadOutput } from './read-file'
import type { PathEnvironment } from './paths'

const DEFAULT_LINE_LIMIT = 2_000

const BINARY_SNIFF_LENGTH = 4096

const NUL_BYTE = 0

export { readInputSchema } from './inputs'

const description = [
  'Read a file from the filesystem. A relative path resolves against the project directory.',
  'A PNG, JPEG, GIF or WebP file comes back as a picture you can look at when it is small enough to send.',
  'A PDF comes back as a file you can read natively, when it is small enough to send.',
  'Output is line-numbered and tab-separated, one output line per line of the file. Use offset to start at a given 1-based line, and limit to cap how many come back.',
  `At most ${DEFAULT_LINE_LIMIT} lines come back at a time, each clipped at ${MAX_LINE_CHARS} characters. When that happens, the result says so and names the line to resume from.`,
  'Do not reread a file just to confirm a successful edit. Read it again if its contents may have changed.',
  'Use grep to find what you need in a file too large to take in one read.',
].join(' ')

export type ReadOutput = { path: string; lines: number; truncated: boolean }

export type ReadToolOutput = ReadOutput | ImageReadOutput | FileReadOutput

const isReadOutput = (output: unknown): output is ReadOutput =>
  typeof output === 'object' &&
  output !== null &&
  'truncated' in output &&
  typeof (output as ReadOutput).truncated === 'boolean'

export type ReadToolArgs = {
  files: AgentFileSystemPort
  pathEnv?: PathEnvironment | undefined
}

export class ReadTool extends SchemaTool<typeof readInputSchema> {
  readonly name = 'read'
  readonly description = description
  readonly effect = EToolEffect.Read
  override readonly isConcurrencySafe = (): boolean => true
  override readonly revealsWholeFile = ({
    input,
    output,
  }: WholeFileClaim<z.output<typeof readInputSchema>>): boolean =>
    input.offset === undefined &&
    input.limit === undefined &&
    isReadOutput(output) &&
    !output.truncated
  readonly inputSchema = readInputSchema
  override readonly pathFields: readonly DeclaredPathField[] = [
    {
      field: 'path',
      presence: EPathPresence.Required,
      form: EPathForm.Absolute,
      content: EContentAccess.Reads,
    },
  ]

  private readonly files: AgentFileSystemPort
  private readonly pathEnv: PathEnvironment | undefined

  constructor(args: ReadToolArgs) {
    super()
    this.files = args.files
    this.pathEnv = args.pathEnv
  }

  protected override async run({
    input,
    projectDirectory,
    threadId,
  }: ToolRun<typeof readInputSchema>): Promise<ToolOutcome> {
    const rawPath = input.path
    const resolved = resolveToolPath({ projectDirectory, path: rawPath, env: this.pathEnv })
    if (!resolved.ok) return { ok: false, reason: resolved.reason }
    const path = resolved.path
    const { offset, limit } = input
    const found = await this.files
      .readWithStat({ path, length: READ_WINDOW_BYTES, threadId })
      .catch(nullIfMissing)
    if (found === null) {
      return {
        ok: false,
        reason: await missingPathReason({
          path,
          files: this.files,
          threadId,
          ...(resolved.anchored ? { resolvedFrom: { raw: rawPath, projectDirectory } } : {}),
        }),
      }
    }
    const { stats, bytes } = found
    if (stats.isDirectory()) {
      return {
        ok: false,
        reason: `${path} is a directory. Use glob or grep to inspect its contents.`,
      }
    }
    if (bytes === null) return { ok: false, reason: `${path} is not a regular file.` }

    const head = bytes.subarray(0, BINARY_SNIFF_LENGTH)

    const mediaType = imageMediaType(head)
    if (mediaType !== null) {
      return readImage({ path, mediaType, byteLength: stats.size, head, bytes })
    }

    const fileMediaType = nativeFileMediaType(head)
    if (fileMediaType !== null) {
      return readFile({ path, mediaType: fileMediaType, byteLength: stats.size, bytes })
    }

    if (head.includes(NUL_BYTE)) {
      return { ok: false, reason: `${path} looks like a binary file and cannot be read as text.` }
    }

    const firstLine = offset ?? 1
    const scan = await scanLines({
      firstWindow: bytes,
      readWindow: (range) => this.files.readRange({ path, ...range, threadId }),
      firstLine,
      limit: limit ?? DEFAULT_LINE_LIMIT,
    })

    if (scan.kind === EScan.TooFar) {
      return {
        ok: false,
        reason: tooFarReason({ path, firstLine, scannedLines: scan.scannedLines }),
      }
    }

    if (scan.kind === EScan.PastEnd) {
      return {
        ok: true,
        output: { path, lines: 0, truncated: scan.totalLines > 0 } satisfies ReadOutput,
        modelText:
          scan.totalLines === 0
            ? `${path} exists but is empty.`
            : `${path} has ${scan.totalLines} lines. Line ${firstLine} is past the end of the file.`,
      }
    }

    const notice = noticeFor({ path, scan })
    const numbered = scan.lines.map((line, index) => `${firstLine + index}\t${line}`).join('\n')

    return {
      ok: true,
      output: {
        path,
        lines: scan.lines.length,
        truncated: firstLine > 1 || scan.stop !== EStop.EndOfFile || scan.clipped > 0,
      } satisfies ReadOutput,
      modelText: notice === undefined ? numbered : `${numbered}\n\n${notice}`,
    }
  }
}
