import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { sha256 } from './fingerprint'

const INERT_FIELDS = new Set([
  'scripts',
  'version',
  'description',
  'keywords',
  'author',
  'contributors',
  'maintainers',
  'license',
  'repository',
  'homepage',
  'bugs',
  'funding',
])
const SCRIPT_TOKEN_BREAK = /[\s'"&|;()]+/

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readManifest(params: { repoRoot: string; path: string }) {
  try {
    const manifest: unknown = JSON.parse(readFileSync(join(params.repoRoot, params.path), 'utf8'))
    return isRecord(manifest) ? manifest : undefined
  } catch {
    return undefined
  }
}

const digestOf = (fields: Array<[string, unknown]>) => `manifest:${sha256(JSON.stringify(fields))}`

function scriptsBehindTest(scripts: Record<string, unknown>) {
  const reached = new Set<string>()
  const pending = ['test']
  for (let name = pending.pop(); name !== undefined; name = pending.pop()) {
    if (reached.has(name) || !(name in scripts)) continue
    reached.add(name)
    pending.push(`pre${name}`, `post${name}`, ...String(scripts[name]).split(SCRIPT_TOKEN_BREAK))
  }
  return Object.entries(scripts).filter(([name]) => reached.has(name))
}

export function resolvingManifestDigest(params: { repoRoot: string; path: string }) {
  const manifest = readManifest(params)
  if (!manifest) return undefined
  return digestOf(Object.entries(manifest).filter(([field]) => !INERT_FIELDS.has(field)))
}

export function testingManifestDigest(params: { repoRoot: string; path: string }) {
  const manifest = readManifest(params)
  if (!manifest || !isRecord(manifest.scripts) || !('test' in manifest.scripts)) return undefined
  return digestOf(Object.entries({ ...manifest, scripts: scriptsBehindTest(manifest.scripts) }))
}
