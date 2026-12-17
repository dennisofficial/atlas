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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function resolvingManifestDigest(params: { repoRoot: string; path: string }) {
  let manifest: unknown
  try {
    manifest = JSON.parse(readFileSync(join(params.repoRoot, params.path), 'utf8'))
  } catch {
    return undefined
  }
  if (!isRecord(manifest)) return undefined
  const read = Object.entries(manifest).filter(([field]) => !INERT_FIELDS.has(field))
  return `manifest:${sha256(JSON.stringify(read))}`
}
