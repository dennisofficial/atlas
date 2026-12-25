/**
 * What a child process reads is invisible to the recorder, so each spawn is classified by
 * what it can see:
 *  - a program that touches no files (ps, echo), or one run outside the repo whose arguments
 *    name no repo path (ssh-keygen -f /tmp/k, git in a temp dir), cannot read repo inputs;
 *    binaries and files under node_modules are covered by the project's lockfile closure in the
 *    global key;
 *  - `bun|node <repo script>` reads the static import graph of every script it names, which is
 *    recorded as the spec's own imports are: by the code it runs, so a type-only edit is not a
 *    change;
 *  - `setsid`, `nohup`, the sandbox workload prelude (`sh -c '…exec "$@"' sh cmd`) and a
 *    `sh -c` of plain words are classified by the command they wrap;
 *  - `git -C <dir>` runs in `<dir>`; `ln`, `mkdir`, `touch` and `cp` read only the paths they name;
 *  - the prisma CLI (`prisma`, `bunx prisma`, `bun x|run prisma`) run in a directory that holds
 *    `prisma.config.ts` reads that project: every file below it, and its listing;
 *  - anything else, including any unknown program run with a repo cwd, makes the test file
 *    uncacheable.
 * Runtime reads inside a child script stay invisible; the nightly full run guards that gap.
 */
import fs from 'node:fs'
import { basename, isAbsolute, join, resolve } from 'node:path'
import { SKIPPED_IN_TREES } from './fingerprint'
import { traceImports, type TracedImports } from './import-graph'
import { unwrapShell } from './shell-wrappers'

const realpathSync = fs.realpathSync.bind(fs)
const readdirSync = fs.readdirSync.bind(fs)
const existsSync = fs.existsSync.bind(fs)

const NO_FILESYSTEM = new Set([
  'ps',
  'true',
  'false',
  'echo',
  'sleep',
  'kill',
  'id',
  'uname',
  'which',
  'mkfifo',
  'pgrep',
  'pkill',
])
const NAMED_PATHS_ONLY = new Set(['ln', 'mkdir', 'touch', 'cp'])
const PROCESS_WRAPPERS = new Set(['setsid', 'nohup'])
const SCRIPT_RUNNERS = new Set(['bun', 'node'])
const SCRIPT = /\.[cm]?[jt]sx?$/
const PRISMA_CONFIG = 'prisma.config.ts'

export type SpawnVerdict = { command: string; uncacheable: boolean }

function realpath(path: string) {
  try {
    return realpathSync(path)
  } catch {
    return path
  }
}

function spawnShape(args: unknown[]) {
  const [first, second, third] = args
  const options = [first, second, third].find(
    (value): value is { cmd?: unknown; cwd?: unknown } =>
      typeof value === 'object' && value !== null && !Array.isArray(value),
  )
  const raw: unknown[] = Array.isArray(first)
    ? first
    : Array.isArray(options?.cmd)
      ? options.cmd
      : [first, ...(Array.isArray(second) ? second : [])]
  const argv = unwrapShell({ argv: raw.map(String), basename })
    .flatMap((part) => part.split(/\s+/))
    .filter(Boolean)
  const wrapped = argv.findIndex(
    (part) => !PROCESS_WRAPPERS.has(basename(part)) && !part.startsWith('-'),
  )
  const cwd = typeof options?.cwd === 'string' ? options.cwd : process.cwd()
  return { argv: wrapped > 0 ? argv.slice(wrapped) : argv, cwd }
}

function packageBinary(argv: string[]) {
  const program = basename(argv[0] ?? '')
  const operands = argv.slice(1).filter((token) => !token.startsWith('-'))
  if (program === 'bunx') return operands[0]
  if (program === 'bun' && (operands[0] === 'x' || operands[0] === 'run')) return operands[1]
  return program
}

function filesBelow(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (SKIPPED_IN_TREES.has(entry.name)) return []
    const path = join(directory, entry.name)
    if (entry.isDirectory()) return filesBelow(path)
    return entry.isFile() ? [path] : []
  })
}

function gitDirectory(params: { argv: string[]; cwd: string }) {
  const { argv, cwd } = params
  let directory = cwd
  let index = 1
  while (index < argv.length && argv[index]?.startsWith('-')) {
    const option = argv[index]
    const value = argv[index + 1]
    if (option === '-C' && value !== undefined) directory = resolve(directory, value)
    index += option === '-C' || option === '-c' ? 2 : 1
  }
  return directory
}

export function createSpawnClassifier(params: {
  repoRoot: string | undefined
  recordFile: (path: string) => void
  recordModules: (graph: TracedImports) => void
  recordTree: (path: string) => void
}) {
  const { repoRoot, recordFile, recordModules, recordTree } = params
  const insideRepo = (path: string) =>
    Boolean(repoRoot) && (path === repoRoot || path.startsWith(`${repoRoot}/`))

  const repoPathsIn = (argv: string[], cwd: string) =>
    argv
      .map((token) => token.replace(/^['"]|['"]$/g, '').replace(/^--?[\w-]+=/, ''))
      .filter((token) => token.includes('/') || SCRIPT.test(token))
      .map((token) => (isAbsolute(token) ? token : resolve(cwd, token)))
      .filter(insideRepo)

  const classify = (args: unknown[]): SpawnVerdict => {
    try {
      return classifyOrThrow(args)
    } catch {
      return { command: 'unclassifiable spawn', uncacheable: true }
    }
  }

  const classifyOrThrow = (args: unknown[]): SpawnVerdict => {
    const shape = spawnShape(args)
    const { argv } = shape
    const command = `${argv.join(' ').slice(0, 300)} @ ${shape.cwd}`
    const program = basename(argv[0] ?? '')
    if (NO_FILESYSTEM.has(program)) return { command, uncacheable: false }
    const cwd = program === 'git' ? gitDirectory(shape) : shape.cwd
    if (NAMED_PATHS_ONLY.has(program)) {
      const operands = argv.slice(1).filter((token) => !token.startsWith('-'))
      const readsRepo = operands.some((token) => insideRepo(resolve(cwd, token)))
      return { command, uncacheable: readsRepo || operands.length === 0 }
    }
    const named = repoPathsIn(argv.slice(1), cwd).filter((path) => !path.includes('/node_modules/'))
    if (named.length === 0 && !insideRepo(cwd)) return { command, uncacheable: false }
    const prismaProject =
      packageBinary(argv) === 'prisma' && existsSync(join(cwd, PRISMA_CONFIG)) && insideRepo(cwd)
    if (prismaProject && named.every((path) => path.startsWith(`${cwd}/`))) {
      recordTree(cwd)
      for (const file of filesBelow(cwd)) recordFile(file)
      return { command, uncacheable: false }
    }
    const scripts = named.filter((path) => SCRIPT.test(path))
    if (SCRIPT_RUNNERS.has(program) && scripts.length > 0 && repoRoot) {
      const graphs = scripts.map((script) => traceImports({ entry: realpath(script), repoRoot }))
      if (graphs.every((graph) => !graph.failure)) {
        for (const graph of graphs) recordModules(graph)
        return { command, uncacheable: false }
      }
    }
    return { command, uncacheable: true }
  }

  return { classify }
}
