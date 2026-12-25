import childProcess from 'node:child_process'
import fs from 'node:fs'
import { promisify } from 'node:util'
import { mock } from 'bun:test'
import { ENV_NAMES_MARKER, SESSION_ONLY_ENV } from './fingerprint'
import { type Fn, isRecursive, type RecorderContext, toRepoPath, wrap } from './fs-track'
import { moduleReads } from './record'
import { createSpawnClassifier } from './spawn'
import { EPathSink } from './types'

const SPAWN_NAMES = ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork']

type Marking = Fn & { [promisify.custom]?: Fn }

function installFs(context: RecorderContext) {
  const promises = fs.promises
  const apply =
    (target: object, names: string[], mode: Parameters<typeof wrap>[0]['mode']) =>
    (sink: (args: unknown[]) => EPathSink) =>
      wrap({ context, target, names, mode, sink })
  const read = () => EPathSink.Files
  const listing = (args: unknown[]) => (isRecursive(args[1]) ? EPathSink.Trees : EPathSink.Dirs)
  const exists = () => EPathSink.Stats
  const stat = () => EPathSink.StatInfo
  const lstat = () => EPathSink.LstatInfo
  apply(fs, ['readFileSync', 'openSync'], 'sync')(read)
  apply(fs, ['readFile', 'open'], 'callback')(read)
  apply(promises, ['readFile', 'open'], 'promise')(read)
  apply(fs, ['createReadStream'], 'stream')(read)
  apply(fs, ['readdirSync', 'opendirSync'], 'sync')(listing)
  apply(fs, ['readdir', 'opendir'], 'callback')(listing)
  apply(promises, ['readdir', 'opendir'], 'promise')(listing)
  apply(fs, ['existsSync', 'accessSync'], 'sync')(exists)
  apply(fs, ['exists', 'access'], 'callback')(exists)
  apply(promises, ['access'], 'promise')(exists)
  apply(fs, ['statSync'], 'sync')(stat)
  apply(fs, ['stat'], 'callback')(stat)
  apply(promises, ['stat'], 'promise')(stat)
  apply(fs, ['lstatSync'], 'sync')(lstat)
  apply(fs, ['lstat'], 'callback')(lstat)
  apply(promises, ['lstat'], 'promise')(lstat)
}

function installSpawn(context: RecorderContext) {
  const spawns = createSpawnClassifier({
    repoRoot: context.repoRoot,
    recordFile: (path) => context.current()?.observe({ path, sink: EPathSink.ChildFiles }),
    recordModules: (graph) => {
      const record = context.current()
      for (const read of moduleReads(graph)) record?.observe(read)
    },
    recordTree: (path) => context.current()?.observe({ path, sink: EPathSink.ChildTrees }),
  })
  const marking = (fn: Fn) =>
    function (this: unknown, ...args: unknown[]) {
      const record = context.current()
      if (record) {
        const verdict = spawns.classify(args)
        if (verdict.uncacheable) {
          record.markUncacheable(`started a child process (${verdict.command})`)
        }
      }
      return fn.apply(this, args)
    }
  const processes = childProcess as unknown as Record<string, Marking | undefined>
  for (const name of SPAWN_NAMES) {
    const original = processes[name]
    if (!original) continue
    const wrapper: Marking = marking(original)
    const custom = original[promisify.custom]
    if (custom) Object.defineProperty(wrapper, promisify.custom, { value: marking(custom) })
    processes[name] = wrapper
  }
  const bun = Bun as unknown as Record<string, unknown>
  for (const name of ['spawn', 'spawnSync']) {
    const original = bun[name]
    if (typeof original === 'function') bun[name] = marking(original as Fn)
  }
  const shell = bun.$
  if (typeof shell === 'function') {
    const mark = () => context.current()?.markUncacheable('ran a Bun shell command')
    bun.$ = new Proxy(shell, {
      apply(target, self, args) {
        mark()
        return Reflect.apply(target, self, args)
      },
    })
  }
  const bunFile = bun.file
  if (typeof bunFile === 'function') {
    bun.file = function (this: unknown, ...args: unknown[]) {
      const path = toRepoPath({ target: args[0], repoRoot: context.repoRoot })
      if (path) context.current()?.observe({ path, sink: EPathSink.Files })
      return bunFile.apply(this, args)
    }
  }
}

function globRoot(args: unknown[]): unknown {
  const [options] = args
  if (typeof options === 'string') return options
  if (typeof options === 'object' && options !== null && 'cwd' in options && options.cwd) {
    return options.cwd
  }
  return process.cwd()
}

function installGlob(context: RecorderContext) {
  const prototype = Bun.Glob.prototype as unknown as Record<string, Fn | undefined>
  for (const name of ['scan', 'scanSync']) {
    const original = prototype[name]
    if (!original) continue
    prototype[name] = function (this: unknown, ...args: unknown[]) {
      const path = toRepoPath({ target: globRoot(args), repoRoot: context.repoRoot })
      if (path) context.current()?.observe({ path, sink: EPathSink.Trees })
      return original.apply(this, args)
    }
  }
}

function installEnv(context: RecorderContext) {
  const realEnv = process.env
  const recordKey = (key: string | symbol) => {
    if (typeof key !== 'string' || SESSION_ONLY_ENV.test(key)) return
    context.current()?.env.add(key)
  }
  process.env = new Proxy(realEnv, {
    get(target, key) {
      recordKey(key)
      return Reflect.get(target, key)
    },
    set(target, key, value) {
      return Reflect.set(target, key, value)
    },
    has(target, key) {
      recordKey(key)
      return Reflect.has(target, key)
    },
    getOwnPropertyDescriptor(target, key) {
      recordKey(key)
      return Reflect.getOwnPropertyDescriptor(target, key)
    },
    ownKeys(target) {
      context.current()?.env.add(ENV_NAMES_MARKER)
      return Reflect.ownKeys(target)
    },
  })
}

// Bun ignores syncBuiltinESMExports, so named imports of builtins only see the
// wrappers once the builtin modules themselves are replaced by mock.module.
function remockBuiltins() {
  const fsExports = { ...fs, default: fs }
  const promisesExports = { ...fs.promises, default: fs.promises }
  const processExports = { ...childProcess, default: childProcess }
  for (const name of ['node:fs', 'fs']) mock.module(name, () => fsExports)
  for (const name of ['node:fs/promises', 'fs/promises']) mock.module(name, () => promisesExports)
  for (const name of ['node:child_process', 'child_process']) {
    mock.module(name, () => processExports)
  }
}

export function installRecorder(context: RecorderContext) {
  installFs(context)
  installSpawn(context)
  installGlob(context)
  installEnv(context)
  remockBuiltins()
}
