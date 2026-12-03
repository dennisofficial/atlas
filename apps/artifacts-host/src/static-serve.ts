import {
  WORKER_DIRECTORY,
  contentTypeOf,
  routeCandidatesOf,
  sanitizeRequestPath,
  type ArtifactSpec,
  type RouteCandidate,
} from '@dltech/atlas-artifacts'

import { cacheHeadersOf } from './cache-headers'
import { injectIntoHtml, injectedEtagOf } from './html-inject'
import { securityHeaders } from './http-headers'
import { artifactNotFoundHtml, deploymentNotFoundHtml } from './pages'
import type { ObjectFetcher, StoredObject } from './route-object'

export const SERVED_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD'])

export const methodNotAllowed = (): Response =>
  new Response(null, {
    status: 405,
    headers: {
      ...securityHeaders(),
      ...cacheHeadersOf({ path: '', status: 405 }),
      Allow: 'GET, HEAD',
    },
  })

const htmlResponse = ({
  request,
  html,
  status,
}: {
  request: Request
  html: string
  status: 404
}): Response =>
  new Response(request.method === 'HEAD' ? null : html, {
    status,
    headers: {
      ...securityHeaders(),
      ...cacheHeadersOf({ path: '', status }),
      'Content-Type': 'text/html; charset=utf-8',
    },
  })

export const artifactNotFound = ({ request, host }: { request: Request; host: string }): Response =>
  htmlResponse({ request, html: artifactNotFoundHtml({ host }), status: 404 })

export const deploymentNotFound = ({ request }: { request: Request }): Response =>
  htmlResponse({ request, html: deploymentNotFoundHtml(), status: 404 })

const isWorkerPath = (path: string): boolean =>
  path === WORKER_DIRECTORY || path.startsWith(`${WORKER_DIRECTORY}/`)

export function workerPathRequested(pathname: string): boolean {
  const path = sanitizeRequestPath(pathname)
  if (path === null) return false
  return isWorkerPath(path)
}

const fileHeadersOf = ({
  candidate,
  status,
  etag,
}: {
  candidate: RouteCandidate
  status: 200 | 404
  etag: string | null
}): Record<string, string> => ({
  ...securityHeaders(),
  ...cacheHeadersOf({ path: candidate.path, status }),
  'Content-Type': contentTypeOf(candidate.path),
  ...(etag === null ? {} : { ETag: etag }),
})

const normalizeEtag = (etag: string): string => etag.trim().replace(/^W\//, '')

const etagMatches = ({ header, etag }: { header: string | null; etag: string }): boolean => {
  if (header === null) return false
  const wanted = normalizeEtag(etag)
  return header.split(',').some((entry) => {
    const candidate = normalizeEtag(entry)
    return candidate === '*' || candidate === wanted
  })
}

const injectedResponse = async ({
  request,
  candidate,
  object,
}: {
  request: Request
  candidate: RouteCandidate
  object: StoredObject
}): Promise<Response> => {
  const etag = injectedEtagOf(object.etag)
  const headers = fileHeadersOf({ candidate, status: 200, etag })
  if (request.method === 'HEAD') {
    await object.body.cancel()
    return new Response(null, { status: 200, headers })
  }
  if (etagMatches({ header: request.headers.get('if-none-match'), etag })) {
    await object.body.cancel()
    return new Response(null, { status: 304, headers })
  }
  const html = await new Response(object.body).text()
  return new Response(await injectIntoHtml(html), { status: 200, headers })
}

const streamedResponse = async ({
  request,
  candidate,
  object,
  status,
}: {
  request: Request
  candidate: RouteCandidate
  object: StoredObject
  status: 200 | 404
}): Promise<Response> => {
  const headers = fileHeadersOf({ candidate, status, etag: null })
  if (request.method === 'HEAD') {
    await object.body.cancel()
    return new Response(null, { status, headers })
  }
  return new Response(object.body, { status, headers })
}

const storedResponse = async ({
  request,
  candidate,
  object,
  status,
}: {
  request: Request
  candidate: RouteCandidate
  object: StoredObject
  status: 200 | 404
}): Promise<Response> => {
  if (status === 200 && contentTypeOf(candidate.path) === 'text/html; charset=utf-8') {
    return injectedResponse({ request, candidate, object })
  }
  return streamedResponse({ request, candidate, object, status })
}

export async function staticResponse({
  request,
  subdomain,
  version,
  serve,
  fetchObject,
}: {
  request: Request
  subdomain: string
  version: number
  serve: ArtifactSpec['serve']
  fetchObject: ObjectFetcher
}): Promise<Response> {
  const resolution = routeCandidatesOf({
    id: subdomain,
    version,
    pathname: new URL(request.url).pathname,
    serve,
  })
  if (resolution === null) return deploymentNotFound({ request })

  for (const candidate of resolution.candidates) {
    if (isWorkerPath(candidate.path)) continue
    const object = await fetchObject(candidate.key)
    if (object === null) continue
    return storedResponse({ request, candidate, object, status: 200 })
  }

  const notFound = resolution.notFound
  if (notFound !== null && !isWorkerPath(notFound.path)) {
    const object = await fetchObject(notFound.key)
    if (object !== null) {
      return storedResponse({ request, candidate: notFound, object, status: 404 })
    }
  }

  return deploymentNotFound({ request })
}
