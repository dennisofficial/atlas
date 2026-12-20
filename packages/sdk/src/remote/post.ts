import type { RemoteAuth } from './types'

export const headersOf = async (auth: RemoteAuth): Promise<Record<string, string>> => {
  const extra = auth.headers === undefined ? {} : await auth.headers()
  return {
    'content-type': 'application/json',
    ...(auth.token === undefined ? {} : { authorization: `Bearer ${auth.token}` }),
    ...extra,
  }
}

/** A 2xx stores the batch, or verifies it as a duplicate. Any other answer asks for a retry. */
export const acceptedOf = async (response: Response): Promise<boolean> => {
  if (!response.ok) return false
  const outcome = (await response.json().catch(() => undefined)) as unknown
  if (outcome === null || typeof outcome !== 'object') return true
  const stored = (outcome as { stored?: unknown }).stored
  if (typeof stored !== 'boolean') return true
  return stored || (outcome as { duplicate?: unknown }).duplicate === true
}
