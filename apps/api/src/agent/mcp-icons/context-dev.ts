import { brandLogoPickOf, type BrandLogo, type BrandLogoPick } from '@dltech/atlas-plugin-mcp/core'
import { z } from 'zod'

import type { OAuthFetch } from '../mcp-oauth/types'

const ENDPOINT = 'https://api.context.dev/v1/brand/retrieve'

const REQUEST_TIMEOUT_MS = 10_000

const BACKOFF_MS = 10 * 60 * 1000

const NOT_FOUND_CODE = /NOT_FOUND/i

const BACKOFF_STATUSES: ReadonlySet<number> = new Set([401, 402, 403, 429])

export enum EBrandLookup {
  Found = 'found',
  None = 'none',
  Transient = 'transient',
}

export type BrandLookupResult =
  | { kind: EBrandLookup.Found; pick: BrandLogoPick }
  | { kind: EBrandLookup.None }
  | { kind: EBrandLookup.Transient }

export type BrandLookup = {
  isConfigured(): boolean
  lookup(domain: string): Promise<BrandLookupResult>
}

const logoSchema = z.object({
  url: z.string().url(),
  type: z.enum(['icon', 'logo']),
  mode: z.enum(['light', 'dark', 'has_opaque_background']),
  resolution: z.object({ aspect_ratio: z.number().optional() }).optional(),
})

const responseSchema = z.object({
  brand: z.object({ logos: z.array(z.unknown()).optional() }).optional(),
})

const logosOf = (body: unknown): BrandLogo[] => {
  const parsed = responseSchema.safeParse(body)
  if (!parsed.success) return []
  return (parsed.data.brand?.logos ?? []).flatMap((entry) => {
    const logo = logoSchema.safeParse(entry)
    return logo.success ? [logo.data] : []
  })
}

const isNotFound = async (response: Response): Promise<boolean> => {
  if (response.status === 404) return true
  if (response.status !== 400) return false
  try {
    const body = (await response.json()) as { error_code?: unknown }
    return typeof body.error_code === 'string' && NOT_FOUND_CODE.test(body.error_code)
  } catch {
    return false
  }
}

export class ContextDevClient implements BrandLookup {
  private backoffUntil = 0

  constructor(
    private readonly args: {
      apiKey: string | undefined
      fetch: OAuthFetch
      now?: (() => number) | undefined
    },
  ) {}

  isConfigured(): boolean {
    return this.args.apiKey !== undefined
  }

  async lookup(domain: string): Promise<BrandLookupResult> {
    if (this.args.apiKey === undefined) return { kind: EBrandLookup.None }
    const now = this.args.now ?? Date.now
    if (now() < this.backoffUntil) return { kind: EBrandLookup.Transient }
    try {
      const response = await this.args.fetch(ENDPOINT, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${this.args.apiKey}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ type: 'by_domain', domain }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      })
      if (BACKOFF_STATUSES.has(response.status)) this.backoffUntil = now() + BACKOFF_MS
      if (await isNotFound(response)) return { kind: EBrandLookup.None }
      if (!response.ok) return { kind: EBrandLookup.Transient }
      return { kind: EBrandLookup.Found, pick: brandLogoPickOf(logosOf(await response.json())) }
    } catch {
      return { kind: EBrandLookup.Transient }
    }
  }
}
