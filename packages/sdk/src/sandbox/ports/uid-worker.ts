export const UID_WORKER_ENV = 'ATLAS_SDK_FS_WORKER'

/**
 * The unprivileged half of the file system port. The controller runs this script with the same
 * interpreter it uses, through the sandbox's privilege-drop prefix, and sends one JSON line per
 * call. It keeps the path confinement, because a controller that resolves paths itself would
 * follow a symlink the sandbox user planted.
 */
export const UID_WORKER_SCRIPT = `
const fs = require('node:fs')
const fsp = require('node:fs/promises')
const crypto = require('node:crypto')
const path = require('node:path')
const readline = require('node:readline')

const config = JSON.parse(process.env.${UID_WORKER_ENV} || '{}')
const root = path.resolve(config.root)
const readRoots = (config.readRoots || []).map(function (entry) { return path.resolve(entry) })

class CallError extends Error {
  constructor(message, code) {
    super(message)
    this.code = code
  }
}

class PathOutsideRootError extends CallError {
  constructor(path, root) {
    super('path "' + path + '" resolves outside the root "' + root + '"', 'EPATHOUTSIDE')
    this.name = 'PathOutsideRootError'
    this.path = path
    this.root = root
  }
}

const insideOf = function (base, target) {
  return target === base || target.indexOf(base + path.sep) === 0
}

const symlinkChain = async function (target) {
  let current = target
  for (let depth = 0; depth < 40; depth += 1) {
    let info
    try {
      info = await fsp.lstat(current)
    } catch (error) {
      return current
    }
    if (!info.isSymbolicLink()) return current
    current = path.resolve(path.dirname(current), await fsp.readlink(current))
  }
  return current
}

const nearestExisting = function (target) {
  let probe = target
  for (;;) {
    try {
      fs.statSync(probe)
      return probe
    } catch (error) {
      const parent = path.dirname(probe)
      if (parent === probe) return probe
      probe = parent
    }
  }
}

const confine = async function (target, write) {
  const absolute = path.resolve(String(target))
  if (write) {
    if (!insideOf(root, absolute)) {
      throw new PathOutsideRootError(target, root)
    }
    if (absolute === root) return absolute
    const realRoot = await fsp.realpath(root)
    const realParent = await fsp.realpath(nearestExisting(path.dirname(absolute)))
    const realTarget = await fsp.realpath(nearestExisting(await symlinkChain(absolute)))
    if (!insideOf(realRoot, realParent) || !insideOf(realRoot, realTarget)) {
      throw new PathOutsideRootError(target, root)
    }
    return absolute
  }
  const bases = [root].concat(readRoots)
  const realTarget = await fsp.realpath(nearestExisting(absolute))
  for (const base of bases) {
    if (!insideOf(base, absolute)) continue
    const realBase = await fsp.realpath(base)
    if (insideOf(realBase, realTarget)) return absolute
    throw new PathOutsideRootError(target, base)
  }
  throw new PathOutsideRootError(target, root)
}

const ownerOf = async function (target) {
  try {
    const info = await fsp.lstat(target)
    if (info.uid === process.getuid()) return null
    if ((info.mode & 0o002) !== 0) return null
    return info.uid
  } catch (error) {
    return null
  }
}

const ownershipMessage = function (target, owner) {
  return (
    'path "' +
    target +
    '" belongs to uid ' +
    owner +
    ', not the sandbox uid ' +
    process.getuid() +
    '. Give the workspace and every directory the agent writes to to uid ' +
    process.getuid() +
    ', or make them world-writable.'
  )
}

const guardOwnership = async function (target) {
  const owner = (await ownerOf(target)) ?? (await ownerOf(path.dirname(target)))
  if (owner !== null) throw new CallError(ownershipMessage(target, owner), 'EACCES')
}

const readable = async function (target) {
  try {
    await fsp.access(target, fs.constants.R_OK)
    return true
  } catch (error) {
    return false
  }
}

const walk = async function (directory, found) {
  let entries
  try {
    entries = await fsp.readdir(directory, { withFileTypes: true })
  } catch (error) {
    return found
  }
  for (const entry of entries) {
    const full = path.join(directory, entry.name)
    if (entry.isDirectory()) await walk(full, found)
    else if (entry.isFile() && (await readable(full))) found.push(full)
  }
  return found
}

const handlers = {
  stat: async function (args) {
    const info = await fsp.stat(await confine(args.path, false))
    return {
      size: info.size,
      mode: info.mode,
      mtimeMs: info.mtimeMs,
      file: info.isFile(),
      directory: info.isDirectory(),
    }
  },
  readLink: async function (args) {
    const target = await confine(args.path, false)
    try {
      return await fsp.readlink(target)
    } catch (error) {
      if (error && error.code === 'EINVAL') return null
      if (error && error.code === 'ENOENT') return null
      throw error
    }
  },
  readFile: async function (args) {
    return await fsp.readFile(await confine(args.path, false), 'utf8')
  },
  readBytes: async function (args) {
    const bytes = await fsp.readFile(await confine(args.path, false))
    return bytes.toString('base64')
  },
  writeFile: async function (args) {
    const file = await confine(args.path, true)
    await guardOwnership(file)
    const content = args.base64 ? Buffer.from(args.content, 'base64') : args.content
    const options = args.mode === undefined ? {} : { mode: args.mode }
    if (args.atomic) {
      const destination = file + '.tmp-' + crypto.randomBytes(8).toString('hex')
      await fsp.writeFile(destination, content, { flag: 'wx', ...options })
      await fsp.rename(destination, file)
    } else {
      await fsp.writeFile(file, content, options)
    }
    if (args.mode !== undefined) await fsp.chmod(file, args.mode)
  },
  removeFile: async function (args) {
    const file = await confine(args.path, true)
    await guardOwnership(file)
    await fsp.rm(file, { force: true })
  },
  mkdir: async function (args) {
    await fsp.mkdir(await confine(args.path, true), { recursive: true })
  },
  rename: async function (args) {
    const from = await confine(args.from, true)
    const to = await confine(args.to, true)
    await guardOwnership(from)
    await guardOwnership(to)
    await fsp.rename(from, to)
  },
  readDirectory: async function (args) {
    const entries = await fsp.readdir(await confine(args.path, false), { withFileTypes: true })
    return entries.map(function (entry) {
      return { name: entry.name, file: entry.isFile(), directory: entry.isDirectory() }
    })
  },
  glob: async function (args) {
    return await walk(await confine(args.cwd, false), [])
  },
}

const reply = function (value) {
  process.stdout.write(JSON.stringify(value) + '\\n')
}

const handle = function (line) {
  if (line.trim() === '') return
  let request
  try {
    request = JSON.parse(line)
  } catch (error) {
    reply({ id: null, ok: false, error: { message: 'request is not JSON' } })
    return
  }
  const handler = handlers[request.method]
  if (typeof request.id !== 'string' || handler === undefined) {
    reply({ id: null, ok: false, error: { message: 'request names no known method' } })
    return
  }
  handler(request.args || {}).then(
    function (result) {
      reply({ id: request.id, ok: true, result: result === undefined ? null : result })
    },
    function (error) {
      reply({
        id: request.id,
        ok: false,
        error: {
          message: error && error.message ? error.message : String(error),
          code: error && error.code ? error.code : undefined,
          path: error && error.path ? error.path : undefined,
          root: error && error.root ? error.root : undefined,
        },
      })
    },
  )
}

const main = async function () {
  process.stdout.write(JSON.stringify({ ready: true }) + '\\n')
  for await (const line of readline.createInterface({ input: process.stdin })) handle(line)
}

main().catch(function (error) {
  process.stderr.write(String(error && error.message ? error.message : error) + '\\n')
  process.exit(1)
})
`
