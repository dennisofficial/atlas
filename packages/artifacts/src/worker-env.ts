export const ARTIFACT_WORKER_ENV_HASH_LENGTH = 8

const FNV_OFFSET_BASIS = 0x811c9dc5
const FNV_PRIME = 0x01000193
const NUL = '\u0000'

const materialOf = (args: {
  names: readonly string[]
  values: Readonly<Record<string, string>>
}): string => {
  const keys = [...new Set([...args.names, ...Object.keys(args.values)])].sort()
  return keys.map((key) => `${key}=${args.values[key] ?? ''}`).join(NUL)
}

export function artifactWorkerEnvHash(args: {
  names: readonly string[]
  values: Readonly<Record<string, string>>
}): string {
  const material = materialOf(args)
  let hash = FNV_OFFSET_BASIS
  for (let index = 0; index < material.length; index += 1) {
    hash ^= material.charCodeAt(index)
    hash = Math.imul(hash, FNV_PRIME) >>> 0
  }
  return hash.toString(16).padStart(ARTIFACT_WORKER_ENV_HASH_LENGTH, '0')
}

export function artifactWorkerIdOf(args: {
  subdomain: string
  version: number
  envHash?: string | undefined
}): string {
  const base = `${args.subdomain}:v${args.version}`
  return args.envHash === undefined ? base : `${base}:${args.envHash}`
}
