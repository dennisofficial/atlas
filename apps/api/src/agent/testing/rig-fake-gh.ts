import { spawnSync } from 'node:child_process'
import { appendFileSync, existsSync, readFileSync } from 'node:fs'

const BOT_ENV = {
  GIT_AUTHOR_NAME: 'atlas-by-dl[bot]',
  GIT_AUTHOR_EMAIL: 'bot@users.noreply.github.com',
  GIT_COMMITTER_NAME: 'GitHub',
  GIT_COMMITTER_EMAIL: 'noreply@github.com',
}

const NO_SUCH_REF = '0'.repeat(40)
const HELD_COMMIT = 2

const separator = process.argv.indexOf('--')
const own = process.argv.slice(2, separator)
const words = process.argv.slice(separator + 1)
const flag = (name: string): string => own[own.indexOf(`--${name}`) + 1] ?? ''

const linesOf = (path: string): string[] =>
  existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean) : []

const git = (argv: readonly string[], input?: string) =>
  spawnSync('git', [...argv], {
    cwd: flag('bare'),
    env: { ...process.env, ...BOT_ENV },
    encoding: 'utf8',
    ...(input === undefined ? {} : { input }),
  })

const fieldsOf = (): [string, string][] =>
  words.flatMap((word, index) => {
    if (word !== '-f' && word !== '-F') return []
    const field = words[index + 1] ?? ''
    const equals = field.indexOf('=')
    return [[field.slice(0, equals), field.slice(equals + 1)] as [string, string]]
  })

const answer = (text: string): never => {
  process.stdout.write(`${text}\n`)
  process.exit(0)
}

const refuse = (message: string): never => {
  process.stderr.write(`gh: ${message}\n`)
  process.exit(1)
}

const holdOnce = (): void => {
  if (linesOf(flag('log')).length + 1 !== HELD_COMMIT) return
  const first = linesOf(flag('runs')).length === 0
  appendFileSync(flag('runs'), 'held\n')
  if (first) readFileSync(flag('gate'))
}

const createCommit = (fields: readonly [string, string][]): never => {
  const valuesOf = (name: string) =>
    fields.filter(([key]) => key === name).map(([, value]) => value)
  holdOnce()
  const made = git(
    [
      'commit-tree',
      valuesOf('tree')[0] ?? '',
      ...valuesOf('parents[]').flatMap((parent) => ['-p', parent]),
      '-F',
      '-',
    ],
    valuesOf('message')[0] ?? '',
  )
  if (made.status !== 0) return refuse(`Tree SHA does not exist (HTTP 422) ${made.stderr}`)
  appendFileSync(flag('log'), `${made.stdout.trim()}\n`)
  return answer(`${made.stdout.trim()} true`)
}

const moveRef = (args: { ref: string; sha: string; old?: string }): never => {
  if (args.old === undefined && git(['merge-base', '--is-ancestor', args.ref, args.sha]).status) {
    return refuse('Update is not a fast forward (HTTP 422)')
  }
  const old = args.old === undefined ? [] : [args.old]
  const moved = git(['update-ref', args.ref, args.sha, ...old])
  return moved.status === 0 ? answer('{}') : refuse('Reference already exists (HTTP 422)')
}

const method = words[words.indexOf('-X') + 1] ?? ''
const path = words[words.indexOf('-X') + 2] ?? ''
const fields = fieldsOf()
const fieldOf = (name: string): string => fields.find(([key]) => key === name)?.[1] ?? ''

if (method === 'POST' && path.endsWith('/git/commits')) createCommit(fields)
if (method === 'POST' && path.endsWith('/git/refs')) {
  moveRef({ ref: fieldOf('ref'), sha: fieldOf('sha'), old: NO_SUCH_REF })
}
const patched = /\/git\/(refs\/heads\/.+)$/.exec(path)
if (method === 'PATCH' && patched !== null) {
  moveRef({ ref: decodeURIComponent(patched[1] ?? ''), sha: fieldOf('sha') })
}
refuse(`Not Found (HTTP 404) ${method} ${path}`)
