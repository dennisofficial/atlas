import { callArtifactEnv } from './ai-credential'

export const ARTIFACT_AI_ENV_CACHE_MS = 60_000

export const ARTIFACT_AI_OAUTH_MARGIN_MS = 5 * 60_000

type CachedEnv = {
  values: Record<string, string>
  fetchedAt: number
  expiresAt: number | undefined
}

const cache = new Map<string, CachedEnv>()

const cacheKeyOf = (args: { subdomain: string; names: readonly string[] }): string =>
  `${args.subdomain}\u0000${[...args.names].sort().join('\u0000')}`

const stillFresh = (args: { entry: CachedEnv; now: number }): boolean => {
  if (args.now - args.entry.fetchedAt >= ARTIFACT_AI_ENV_CACHE_MS) return false
  if (args.entry.expiresAt === undefined) return true
  return args.now < args.entry.expiresAt - ARTIFACT_AI_OAUTH_MARGIN_MS
}

export async function loadArtifactAiEnv(args: {
  subdomain: string
  names: readonly string[]
  origin: string | undefined
  secret: string | undefined
  now?: (() => number) | undefined
  fetchFn?: typeof fetch | undefined
}): Promise<Record<string, string>> {
  const now = args.now ?? Date.now
  const key = cacheKeyOf(args)
  const cached = cache.get(key)
  if (cached !== undefined && stillFresh({ entry: cached, now: now() })) return cached.values
  try {
    const answer = await callArtifactEnv({
      origin: args.origin,
      secret: args.secret,
      subdomain: args.subdomain,
      fetchFn: args.fetchFn,
    })
    const expiresAt = answer.expiresAt === undefined ? undefined : Date.parse(answer.expiresAt)
    cache.set(key, {
      values: answer.values,
      fetchedAt: now(),
      expiresAt: expiresAt !== undefined && Number.isFinite(expiresAt) ? expiresAt : undefined,
    })
    for (const name of args.names) {
      if (answer.values[name] === undefined) {
        console.warn(`artifact ${args.subdomain} ai env ${name} is not available`)
      }
    }
    return answer.values
  } catch (error) {
    console.warn(
      `artifact ${args.subdomain} ai env unavailable: ${error instanceof Error ? error.message : String(error)}`,
    )
    return {}
  }
}
