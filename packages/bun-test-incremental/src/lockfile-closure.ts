import { readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { sha256 } from './fingerprint'

const MODELLED_LOCKFILE_VERSION = 3
const DEPENDENCY_FIELDS = [
  'dependencies',
  'devDependencies',
  'optionalDependencies',
  'peerDependencies',
] as const
const PACKAGE_REQUIRED = new Set(['dependencies'])
const WORKSPACE_REQUIRED = new Set(['dependencies', 'devDependencies'])
const FILTERED_SECTIONS = new Set([
  'workspaces',
  'packages',
  'overrides',
  'patchedDependencies',
  'trustedDependencies',
])
const ROOT_WORKSPACE = ''
const WORKSPACE_RESOLUTION = /@workspace:(.+)$/
const UNRESOLVED = '∅'

type Lock = Record<string, unknown> & {
  workspaces: Record<string, unknown>
  packages: Record<string, unknown>
}

type Dependency = { name: string; required: boolean }
type Node = { scope: string[]; deps: Dependency[] }

export type LockfileClosure = {
  digest: string
  manifests: string[]
  patches: string[]
  packages: number
  owners: Array<{ path: string; inside: boolean }>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readLock(repoRoot: string): Lock | undefined {
  let parsed: unknown
  try {
    parsed = Bun.JSONC.parse(readFileSync(join(repoRoot, 'bun.lock'), 'utf8'))
  } catch {
    return undefined
  }
  if (!isRecord(parsed) || parsed.lockfileVersion !== MODELLED_LOCKFILE_VERSION) return undefined
  const { workspaces, packages } = parsed
  if (!isRecord(workspaces) || !isRecord(packages)) return undefined
  return { ...parsed, workspaces, packages }
}

function dependenciesOf(params: { section: unknown; required: Set<string> }): Dependency[] {
  const { section, required } = params
  if (!isRecord(section)) return []
  return DEPENDENCY_FIELDS.flatMap((field) => {
    const deps = section[field]
    if (!isRecord(deps)) return []
    return Object.keys(deps).map((name) => ({ name, required: required.has(field) }))
  })
}

function keySegments(key: string): string[] {
  const segments: string[] = []
  for (const part of key.split('/')) {
    const scope = segments.at(-1)
    if (scope?.startsWith('@') && !scope.includes('/'))
      segments[segments.length - 1] = `${scope}/${part}`
    else segments.push(part)
  }
  return segments
}

function nameOfSpecifier(specifier: string): string {
  const at = specifier.lastIndexOf('@')
  return at > 0 ? specifier.slice(0, at) : specifier
}

function specifierOf(entry: unknown): string | undefined {
  return Array.isArray(entry) && typeof entry[0] === 'string' ? entry[0] : undefined
}

function resolveKey(params: { lock: Lock; scope: string[]; name: string }) {
  const { lock, scope, name } = params
  for (let depth = scope.length; depth >= 0; depth--) {
    const key = [...scope.slice(0, depth), name].join('/')
    if (key in lock.packages) return key
  }
  return undefined
}

function workspaceNode(params: { lock: Lock; path: string }): Node {
  const section = params.lock.workspaces[params.path]
  const name = isRecord(section) && typeof section.name === 'string' ? section.name : undefined
  return {
    scope: params.path && name ? [name] : [],
    deps: dependenciesOf({ section, required: WORKSPACE_REQUIRED }),
  }
}

function walkClosure(params: { lock: Lock; project: string }) {
  const { lock, project } = params
  const workspaces = new Set<string>()
  const keys = new Set<string>()
  const edges: string[] = []
  let missingRequired = 0
  const pending: Array<{ id: string; node: Node }> = []
  const visitWorkspace = (path: string) => {
    if (workspaces.has(path)) return
    workspaces.add(path)
    pending.push({ id: `w:${path}`, node: workspaceNode({ lock, path }) })
  }
  const visitKey = (key: string) => {
    if (keys.has(key)) return
    keys.add(key)
    const entry = lock.packages[key]
    const linked = WORKSPACE_RESOLUTION.exec(specifierOf(entry) ?? '')?.[1]
    if (linked !== undefined) visitWorkspace(linked)
    const section = Array.isArray(entry) ? entry[2] : undefined
    const deps = dependenciesOf({ section, required: PACKAGE_REQUIRED })
    pending.push({ id: `p:${specifierOf(entry) ?? key}`, node: { scope: keySegments(key), deps } })
  }
  visitWorkspace(ROOT_WORKSPACE)
  visitWorkspace(project)
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    for (const { name, required } of next.node.deps) {
      const key = resolveKey({ lock, scope: next.node.scope, name })
      if (key === undefined && required) missingRequired++
      const target = key === undefined ? UNRESOLVED : (specifierOf(lock.packages[key]) ?? key)
      edges.push(`${next.id} ${name}=${target}`)
      if (key !== undefined) visitKey(key)
    }
  }
  return { workspaces, keys, edges, missingRequired }
}

function pickByName(params: { section: unknown; names: Set<string> }) {
  const { section, names } = params
  if (Array.isArray(section)) {
    return section.filter((name) => typeof name === 'string' && names.has(name))
  }
  if (!isRecord(section)) return section
  return Object.entries(section).filter(([key]) => names.has(nameOfSpecifier(key)))
}

const sorted = (values: Iterable<string>) => [...values].sort()

export function lockfileClosure(params: {
  repoRoot: string
  project: string
}): LockfileClosure | undefined {
  const { repoRoot, project } = params
  const lock = readLock(repoRoot)
  const workspace = project === '.' ? ROOT_WORKSPACE : project
  if (lock === undefined || !(workspace in lock.workspaces)) return undefined
  const { workspaces, keys, edges, missingRequired } = walkClosure({ lock, project: workspace })
  if (missingRequired > 0) return undefined
  const entries = [...keys].map((key) => lock.packages[key])
  const specifiers = new Set(entries.map((entry) => specifierOf(entry) ?? ''))
  const names = new Set(entries.flatMap((entry) => [nameOfSpecifier(specifierOf(entry) ?? '')]))
  const patched = isRecord(lock.patchedDependencies)
    ? Object.entries(lock.patchedDependencies).filter(([specifier]) => specifiers.has(specifier))
    : []
  const unfiltered = Object.keys(lock).filter((section) => !FILTERED_SECTIONS.has(section))
  const parts = [
    ...sorted(unfiltered).map((section) => `${section}=${JSON.stringify(lock[section])}`),
    ...sorted(workspaces).map((path) => `w:${path}=${JSON.stringify(lock.workspaces[path])}`),
    ...sorted(entries.map((entry) => `p:${JSON.stringify(entry)}`)),
    ...sorted(edges),
    `overrides=${JSON.stringify(pickByName({ section: lock.overrides, names }))}`,
    `patched=${JSON.stringify(patched)}`,
    `trusted=${JSON.stringify(pickByName({ section: lock.trustedDependencies, names }))}`,
  ]
  return {
    digest: sha256(parts.join('\n')),
    manifests: sorted([...workspaces].map((path) => join(path, 'package.json'))),
    patches: sorted(patched.flatMap(([, path]) => (typeof path === 'string' ? [path] : []))),
    packages: specifiers.size,
    owners: Object.keys(lock.workspaces)
      .filter((path) => path !== ROOT_WORKSPACE)
      .sort((left, right) => right.length - left.length)
      .map((path) => ({ path, inside: workspaces.has(path) })),
  }
}

export function foreignInput(params: {
  closure: LockfileClosure
  repoRoot: string
  paths: string[]
}) {
  const { closure, repoRoot, paths } = params
  for (const absolute of paths) {
    const path = relative(repoRoot, absolute)
    const owner = closure.owners.find((it) => path === it.path || path.startsWith(`${it.path}/`))
    if (owner && !owner.inside) {
      return `read ${path}, which ${owner.path} owns outside the project's lockfile closure`
    }
  }
  return undefined
}
