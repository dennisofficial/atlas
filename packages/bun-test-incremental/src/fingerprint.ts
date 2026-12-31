import {
  type Dirent,
  lstatSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  type Stats,
  statSync,
} from 'node:fs'
import { join } from 'node:path'
import { sha256 } from './digest'
import { inputValueOf } from './env-value'
import { exportSliceDigest, parseSliceKey } from './export-slice'
import { moduleDigest } from './module-digest'

export { sha256 }

/**
 * A dependency key is `<kind>:<repo-relative path>`:
 *  - `f:` file contents (the spec itself, successful fs.readFile/open targets)
 *  - `j:` an imported module: the code Bun runs for it, so an edit to its types
 *         or comments alone is not a change
 *  - `d:` directory listing: entry names and types (fs.readdir/opendir targets)
 *  - `r:` recursive listing: every relative path and type in the subtree,
 *         skipping `node_modules` and `.git` (readdir/opendir with `recursive`)
 *  - `s:` existence/type only (fs.exists/access targets, failed reads)
 *  - `m:` stat metadata: type, size of files, permission bits (fs.stat targets)
 *  - `l:` lstat metadata: as `m:` without following symlinks; a symlink hashes
 *         to its target string (fs.lstat targets)
 *  - `x:` the part of a side-effect-free re-exporting module that supplies the
 *         names after `#` (`x:<path>#<name>,<name>`): its own code and where each
 *         name comes from, not the re-exports of other names
 * Missing paths hash to `missing`, so a file appearing or disappearing is a
 * change. Timestamps, inode and device numbers are never hashed, so a cache
 * stays valid across machines and fresh checkouts. Every kind except `s:` is
 * recorded only after the test observed the path existing.
 */
export type DependencyKind = 'f' | 'j' | 'd' | 'r' | 's' | 'm' | 'l' | 'x'
export type DependencyKey = `${DependencyKind}:${string}`

/**
 * Recorded in a test's env keys when it enumerated `process.env` (Object.keys,
 * spread, for-in): its env digest then also covers the set of variable names.
 * Not a valid variable name, so it cannot collide with a real read.
 */
export const ENV_NAMES_MARKER = '\u0000names'

/**
 * Terminal-session and per-invocation identifiers that differ on every shell or
 * CI run but carry no test semantics; code that spreads process.env reads them
 * all. GitHub's hosted runners set ImageOS/ImageVersion, and a rollout
 * alternates consecutive runs between two image versions for days. Azure-hosted
 * runners set SGX_AESM_ADDR and AWS-hosted ones do not, and a shard lands on either; both
 * name their cloud in HCA_CLOUD_PROVIDER. Each image also pins its Go and Gradle paths
 * (GOROOT_1_27_X64, GRADLE_HOME), which move with the image version.
 * `bun test --parallel` numbers its workers in BUN_TEST_WORKER_ID/JEST_WORKER_ID.
 * Everything else that is read, PATH and HOME included, is part of the fingerprint.
 */
export const SESSION_ONLY_ENV =
  /^(_|PWD|OLDPWD|SHLVL|TERM|TERM_PROGRAM(_VERSION)?|TERM_SESSION_ID|COLORTERM|TMUX|TMUX_PANE|STY|WINDOWID|COLUMNS|LINES|LS_COLORS|SSH_\w+|INVOCATION_ID|JOURNAL_STREAM|SYSTEMD_EXEC_PID|SUDO_COMMAND|BUN_TEST_INCREMENTAL\w*|GITHUB_\w+|ACTIONS_\w+|RUNNER_\w+|ImageOS|ImageVersion|SGX_AESM_ADDR|HCA_CLOUD_PROVIDER|GOROOT_\w+|GRADLE_HOME|BUN_TEST_WORKER_ID|JEST_WORKER_ID)$/

export const SKIPPED_IN_TREES = new Set(['node_modules', '.git'])

export function labelOf(key: DependencyKey) {
  if (key[0] !== 'x') return key
  const { path, names } = parseSliceKey(key.slice(2))
  return `x:${path} (${names.length === 1 ? '1 imported name' : `${names.length} imported names`})`
}

function statType(stat: Stats | Dirent) {
  if (stat.isSymbolicLink()) return 'symlink'
  if (stat.isFile()) return 'file'
  if (stat.isDirectory()) return 'dir'
  return 'other'
}

function statKind(absolute: string) {
  try {
    return statType(statSync(absolute))
  } catch {
    return 'missing'
  }
}

/** Content-derived metadata only: no timestamps, inode or device numbers. */
function metadata(absolute: string, follow: boolean) {
  let stat: Stats
  try {
    stat = follow ? statSync(absolute) : lstatSync(absolute)
  } catch {
    return 'missing'
  }
  const type = statType(stat)
  const mode = (stat.mode & 0o7777).toString(8)
  if (type === 'symlink') return `symlink:${readlinkSync(absolute)}`
  if (type === 'file') return `file:${stat.size}:${mode}`
  return `${type}:${mode}`
}

function listing(absolute: string) {
  return readdirSync(absolute, { withFileTypes: true })
    .map((entry) => `${entry.name}\t${statType(entry)}`)
    .sort()
}

/** Relative path and type of every entry below `absolute`; does not follow symlinks. */
function tree(absolute: string, prefix = ''): string[] {
  const lines: string[] = []
  for (const entry of readdirSync(absolute, { withFileTypes: true })) {
    if (SKIPPED_IN_TREES.has(entry.name)) continue
    const rel = prefix + entry.name
    const type = statType(entry)
    lines.push(`${rel}\t${type}`)
    if (type === 'dir') lines.push(...tree(join(absolute, entry.name), `${rel}/`))
  }
  return lines
}

function errorCode(error: unknown) {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined
  return typeof code === 'string' ? code : 'error'
}

/** Content hasher with a per-instance memo; create a new one to observe new contents. */
export class Hasher {
  private memo = new Map<string, string>()
  hashedFiles = 0
  hashedBytes = 0

  constructor(private readonly repoRoot: string) {}

  /** Never throws: an input that cannot be read (EACCES, a race) hashes to `unreadable:<code>`. */
  hash(key: DependencyKey): string {
    const cached = this.memo.get(key)
    if (cached !== undefined) return cached
    let value: string
    try {
      value = this.compute(key)
    } catch (error) {
      value = `unreadable:${errorCode(error)}`
    }
    this.memo.set(key, value)
    return value
  }

  private compute(key: DependencyKey): string {
    const kind = key[0]
    if (kind === 'x') return this.slice(key)
    const absolute = join(this.repoRoot, key.slice(2))
    if (kind === 'm' || kind === 'l') return metadata(absolute, kind === 'm')
    const type = statKind(absolute)
    if (kind === 's' || type === 'missing') return type
    if (kind === 'd' || kind === 'r') {
      if (type !== 'dir') return type
      return sha256((kind === 'd' ? listing(absolute) : tree(absolute).sort()).join('\n'))
    }
    if (type !== 'file') return type
    const content = readFileSync(absolute)
    this.hashedFiles++
    this.hashedBytes += content.length
    return kind === 'j' ? moduleDigest({ path: absolute, content }) : sha256(content)
  }

  private slice(key: DependencyKey) {
    const { path, names } = parseSliceKey(key.slice(2))
    const absolute = join(this.repoRoot, path)
    const type = statKind(absolute)
    if (type !== 'file') return type
    return exportSliceDigest({ file: absolute, names, repoRoot: this.repoRoot })
  }
}

/**
 * One digest over the named variables, so no full per-variable hash of a secret
 * is stored. With ENV_NAMES_MARKER among the keys it also covers the sorted set of
 * variable names present (minus session-only ones), for tests that enumerate
 * process.env.
 */
export function envDigest(keys: readonly string[], env: NodeJS.ProcessEnv) {
  const unique = [...new Set(keys)].sort()
  const parts = unique
    .filter((key) => key !== ENV_NAMES_MARKER)
    .map((key) => {
      const value = env[key]
      const input = value === undefined ? undefined : inputValueOf({ name: key, value })
      return `${key}=${input === undefined ? '\u0000unset' : sha256(input, 64)}`
    })
  if (unique.includes(ENV_NAMES_MARKER)) {
    const names = Object.keys(env)
      .filter((name) => env[name] !== undefined && !SESSION_ONLY_ENV.test(name))
      .sort()
    parts.push(`${ENV_NAMES_MARKER}=${sha256(names.join('\n'), 64)}`)
  }
  return sha256(parts.join('\n'))
}

export function setEnvNames(keys: readonly string[], env: NodeJS.ProcessEnv) {
  const unique = new Set(keys)
  const candidates = unique.has(ENV_NAMES_MARKER)
    ? Object.keys(env).filter((name) => !SESSION_ONLY_ENV.test(name))
    : [...unique]
  return candidates.filter((name) => name !== ENV_NAMES_MARKER && env[name] !== undefined).sort()
}

const VALUE_TAG_LENGTH = 2

const valueTag = (params: { name: string; value: string }) =>
  sha256(inputValueOf(params), VALUE_TAG_LENGTH)

/** An 8-bit tag per set variable: it names a changed variable and cannot recover a secret. */
export function envValueTags(keys: readonly string[], env: NodeJS.ProcessEnv) {
  const tags: Record<string, string> = {}
  for (const name of [...new Set(keys)].sort()) {
    const value = env[name]
    if (value !== undefined) tags[name] = valueTag({ name, value })
  }
  return tags
}

function changedValueNames(params: {
  tagsBefore: Readonly<Record<string, string>>
  env: NodeJS.ProcessEnv
}) {
  return Object.entries(params.tagsBefore)
    .filter(([name, tag]) => {
      const value = params.env[name]
      return value !== undefined && valueTag({ name, value }) !== tag
    })
    .map(([name]) => name)
    .sort()
}

const LISTED_ENV_NAMES = 5

function listNames(names: readonly string[]) {
  const shown = names.slice(0, LISTED_ENV_NAMES).join(', ')
  const hidden = names.length - LISTED_ENV_NAMES
  return hidden > 0 ? `${shown} and ${hidden} more` : shown
}

export function describeEnvChange(params: {
  keys: readonly string[]
  setBefore: readonly string[]
  tagsBefore: Readonly<Record<string, string>> | undefined
  env: NodeJS.ProcessEnv
}) {
  const { keys, setBefore, tagsBefore, env } = params
  const setNow = setEnvNames(keys, env)
  const before = new Set(setBefore)
  const now = new Set(setNow)
  const appeared = setNow.filter((name) => !before.has(name))
  const vanished = setBefore.filter((name) => !now.has(name))
  const revalued = tagsBefore ? changedValueNames({ tagsBefore, env }) : []
  const changes = [
    appeared.length > 0 ? `now set: ${listNames(appeared)}` : undefined,
    vanished.length > 0 ? `now unset: ${listNames(vanished)}` : undefined,
    revalued.length > 0 ? `value changed: ${listNames(revalued)}` : undefined,
  ].filter((change) => change !== undefined)
  if (changes.length > 0) return changes.join('; ')
  const read = keys.filter((key) => key !== ENV_NAMES_MARKER).length
  return `a value of one of ${read} variables read by the test`
}
