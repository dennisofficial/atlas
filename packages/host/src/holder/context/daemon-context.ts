import type { ProcessPort } from '@dltech/atlas-core'

export const CONTEXT_SCAN_LIMIT = 2_000

const SCAN_TIMEOUT_MS = 60_000

export const MISSING_FOLDER_EXIT_CODE = 3

const NEWEST_FILES_SCRIPT = `set -o pipefail
[ -d "$1" ] || exit ${MISSING_FOLDER_EXIT_CODE}
find "$1/" -ignore_readdir_race -type f -printf '%C@ %T@ %s %P\\0' 2>/dev/null |
  LC_ALL=C sort -zrn |
  { head -zn "$2"; cat >/dev/null; }`

export type ContextScanner = Pick<ProcessPort, 'spawn'>

export type ScannedFile = { path: string; size: number; mtimeMs: number }

export type ContextScan = {
  files: readonly ScannedFile[]
  capped: boolean
  complete: boolean
  missing: boolean
}

const MISSING_FOLDER: ContextScan = { files: [], capped: false, complete: false, missing: true }

export const contextFilePathOf = (args: { root: string; path: string }): string =>
  args.root.endsWith('/') ? `${args.root}${args.path}` : `${args.root}/${args.path}`

const millisecondsOf = (time: string): number => {
  const [seconds = '', fraction = ''] = time.split('.')
  const nanoseconds = Number(fraction.slice(0, 9).padEnd(9, '0'))
  return Number(seconds) * 1000 + nanoseconds / 1_000_000
}

const RECORD = /^\S+ (\S+) (\d+) (.+)$/s

const scannedFileOf = (record: string): ScannedFile | undefined => {
  const [, modifiedAt, size, path] = RECORD.exec(record) ?? []
  if (modifiedAt === undefined || size === undefined || path === undefined) return undefined
  return { path, size: Number(size), mtimeMs: millisecondsOf(modifiedAt) }
}

export const scanContextDir = async (args: {
  processes: ContextScanner
  root: string
  limit?: number | undefined
}): Promise<ContextScan> => {
  const limit = args.limit ?? CONTEXT_SCAN_LIMIT
  const handle = args.processes.spawn({
    cmd: ['bash', '-c', NEWEST_FILES_SCRIPT, 'context-scan', args.root, `${limit + 1}`],
    cwd: '/',
    timeoutMs: SCAN_TIMEOUT_MS,
  })
  const [output, code] = await Promise.all([new Response(handle.stdout).text(), handle.exited])
  if (code === MISSING_FOLDER_EXIT_CODE) return MISSING_FOLDER
  const found = output
    .split('\0')
    .map(scannedFileOf)
    .filter((file) => file !== undefined)
  if (code !== 0 && found.length === 0) {
    throw new Error(`the scan of ${args.root} exited ${code}`)
  }
  const capped = found.length > limit
  return {
    files: found.slice(0, limit),
    capped,
    complete: code === 0 && !capped,
    missing: false,
  }
}
