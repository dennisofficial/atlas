export const SESSION = 'session-context'
export const HEAD_BYTES = 8192
export const ROOT = '/atlas/home/sessions/session-context/context'
export const NOW = 1_700_000_000_000

export type FakeFile = { bytes: Uint8Array; mtimeMs: number; size?: number | undefined }

export type FakeFs = {
  root: string
  files: Map<string, FakeFile>
  dirs: Set<string>
  digests: string[]
  reads: string[]
  scans: number
  latencyMs: number
  failDigests: Set<string>
  partialScan: boolean
  missing: boolean
  onScan: (() => void) | undefined
  watchRoots: string[][]
  armed: string[]
  stopped: string[]
  fetches: string[]
  download: ((url: string) => Promise<Uint8Array | null>) | undefined
  changed: ((event: { watchId: string; paths: string[] }) => void) | undefined
}

export const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text)

export const binaryOf = (...values: readonly number[]): Uint8Array => new Uint8Array(values)

export const fakeFs = (): FakeFs => ({
  root: ROOT,
  files: new Map(),
  dirs: new Set([ROOT]),
  digests: [],
  reads: [],
  scans: 0,
  latencyMs: 0,
  failDigests: new Set(),
  partialScan: false,
  missing: false,
  onScan: undefined,
  watchRoots: [],
  armed: [],
  stopped: [],
  fetches: [],
  download: undefined,
  changed: undefined,
})

const absolute = (fs: FakeFs, path: string): string => `${fs.root}/${path}`

export const parentOf = (path: string): string => path.slice(0, path.lastIndexOf('/'))
const ensureDirectories = (fs: FakeFs, path: string): void => {
  let directory = parentOf(path)
  while (directory.startsWith(fs.root) && !fs.dirs.has(directory)) {
    fs.dirs.add(directory)
    directory = parentOf(directory)
  }
}

export const putFile = (args: {
  fs: FakeFs
  path: string
  bytes?: Uint8Array | undefined
  text?: string | undefined
  mtimeMs?: number | undefined
  size?: number | undefined
}): void => {
  const path = absolute(args.fs, args.path)
  ensureDirectories(args.fs, path)
  args.fs.files.set(path, {
    bytes: args.bytes ?? bytesOf(args.text ?? ''),
    mtimeMs: args.mtimeMs ?? NOW,
    size: args.size,
  })
}

export const removeFile = (args: { fs: FakeFs; path: string }): void => {
  args.fs.files.delete(absolute(args.fs, args.path))
}

export const putDirectory = (args: { fs: FakeFs; path: string }): void => {
  args.fs.dirs.add(absolute(args.fs, args.path))
}

export const announceChanged = (args: {
  fs: FakeFs
  watchId: string
  paths?: readonly string[] | undefined
}): void => {
  args.fs.changed?.({ watchId: args.watchId, paths: [...(args.paths ?? [])] })
}

export const scanOutputOf = (args: { fs: FakeFs; limit: number }): string => {
  const { fs } = args
  return [...fs.files]
    .sort(([, left], [, right]) => right.mtimeMs - left.mtimeMs)
    .slice(0, args.limit)
    .map(([path, file]) => {
      const changedAt = (file.mtimeMs / 1000).toFixed(10)
      const size = file.size ?? file.bytes.byteLength
      return `${changedAt} ${changedAt} ${size} ${path.slice(fs.root.length + 1)}\0`
    })
    .join('')
}
