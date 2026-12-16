import { previewPathOf } from '@dltech/atlas-artifacts'

import { jsonError } from './data-http'
import { securityHeaders } from './http-headers'
import type { ObjectFetcher } from './route-object'

export const PREVIEW_REQUEST_PATH = '/_atlas/preview.jpg'
export const PREVIEW_CONTENT_TYPE = 'image/jpeg'
export const PREVIEW_CACHE_CONTROL = 'no-cache'

const PREVIEW_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD'])

export const previewRequested = (pathname: string): boolean => pathname === PREVIEW_REQUEST_PATH

const methodNotAllowed = (): Response =>
  new Response(null, {
    status: 405,
    headers: {
      ...securityHeaders(),
      'Cache-Control': 'no-store',
      Allow: 'GET, HEAD',
    },
  })

export async function previewResponse({
  request,
  subdomain,
  version,
  fetchObject,
}: {
  request: Request
  subdomain: string
  version: number
  fetchObject: ObjectFetcher
}): Promise<Response> {
  if (!PREVIEW_METHODS.has(request.method)) return methodNotAllowed()

  const object = await fetchObject(previewPathOf({ id: subdomain, version }))
  if (object === null) {
    return jsonError({ status: 404, error: 'preview not found', method: request.method })
  }

  const headers: Record<string, string> = {
    ...securityHeaders(),
    'Cache-Control': PREVIEW_CACHE_CONTROL,
    'Content-Type': PREVIEW_CONTENT_TYPE,
    ETag: object.etag,
  }
  if (request.method === 'HEAD') {
    await object.body.cancel()
    return new Response(null, { status: 200, headers })
  }
  return new Response(object.body, { status: 200, headers })
}
