import { handleStorageRequest, jsonError } from './data-http'
import type { ArtifactHostEnv } from './env'
import { loadArtifactAiEnv } from './ai-env'
import { subdomainOf } from './host-label'
import { securityHeaders } from './http-headers'
import { previewRequested, previewResponse } from './preview'
import { handleRealtimeRequest } from './realtime-http'
import { createObjectFetcher, createRouteFetcher } from './route-object'
import {
  SERVED_METHODS,
  artifactNotFound,
  deploymentNotFound,
  methodNotAllowed,
  staticResponse,
  workerPathRequested,
} from './static-serve'
import { STORAGE_SCRIPT_PATH } from './storage-script'
import type { ArtifactRuntimeStubs } from './worker-runtime'
import { dispatchWorker } from './worker-runtime'

const ATLAS_PREFIX = '/_atlas'

const UNCONFIGURED_BODY = 'artifact host is not configured'

const unconfigured = (): Response =>
  new Response(UNCONFIGURED_BODY, {
    status: 503,
    headers: {
      ...securityHeaders(),
      'Cache-Control': 'no-store',
    },
  })

const domainOf = (env: ArtifactHostEnv): string | undefined =>
  env.ARTIFACT_DOMAIN?.trim() || undefined

const hostOf = (request: Request): string =>
  request.headers.get('host') ?? new URL(request.url).host

const isAtlasPath = (pathname: string): boolean =>
  pathname === STORAGE_SCRIPT_PATH ||
  pathname === ATLAS_PREFIX ||
  pathname.startsWith(`${ATLAS_PREFIX}/`)

export type HandleRequestArgs = {
  request: Request
  env: ArtifactHostEnv
  stubs: ArtifactRuntimeStubs
}

export async function handleRequest({ request, env, stubs }: HandleRequestArgs): Promise<Response> {
  const bucket = env.ARTIFACTS
  if (bucket === undefined) return unconfigured()

  const host = hostOf(request)
  const subdomain = subdomainOf({ host, domain: domainOf(env) })
  if (subdomain === null) return artifactNotFound({ request, host })

  const pathname = new URL(request.url).pathname
  const route = await createRouteFetcher(bucket)(subdomain)
  if (route === null) {
    return isAtlasPath(pathname)
      ? jsonError({ status: 404, error: 'artifact not found', method: request.method })
      : artifactNotFound({ request, host })
  }

  if (previewRequested(pathname)) {
    return previewResponse({
      request,
      subdomain,
      version: route.version,
      fetchObject: createObjectFetcher(bucket),
    })
  }

  if (isAtlasPath(pathname)) {
    const realtime = await handleRealtimeRequest({ request, subdomain, roomOf: stubs.room })
    if (realtime !== null) return realtime
    const response = await handleStorageRequest({ request, subdomain, bucket })
    return response ?? jsonError({ status: 404, error: 'not found', method: request.method })
  }

  if (route.runtime === 'worker' && route.worker !== null) {
    const aiValues =
      route.ai === null
        ? {}
        : await loadArtifactAiEnv({
            subdomain,
            names: route.ai.env,
            origin: env.ATLAS_API_ORIGIN,
            secret: env.ARTIFACTS_HOST_SECRET,
          })
    return dispatchWorker({
      request,
      subdomain,
      route,
      bucket,
      loader: env.LOADER,
      stubs,
      aiValues,
    })
  }

  if (!SERVED_METHODS.has(request.method)) return methodNotAllowed()
  if (workerPathRequested(pathname)) return deploymentNotFound({ request })

  return staticResponse({
    request,
    subdomain,
    version: route.version,
    serve: route.serve,
    fetchObject: createObjectFetcher(bucket),
  })
}
