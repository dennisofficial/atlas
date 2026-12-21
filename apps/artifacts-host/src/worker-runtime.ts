import {
  WORKER_DIRECTORY,
  artifactWorkerEnvHash,
  artifactWorkerIdOf,
  routeVersionPrefixOf,
  workerModuleTypeOf,
  type WorkerModuleType,
} from '@dltech/atlas-artifacts'

import { injectStorageScript } from './html-inject'
import { securityHeaders } from './http-headers'
import type { RoomStub } from './realtime-http'
import type { ArtifactBucket, BucketObject, RouteObject } from './route-object'
import { listAllKeys } from './route-object'

export const HOST_COMPATIBILITY_DATE = '2026-11-11'

export const WORKER_COMPATIBILITY_FLAGS: readonly string[] = ['nodejs_compat']

export type WorkerModule =
  | { js: string }
  | { cjs: string }
  | { text: string }
  | { json: unknown }
  | { wasm: ArrayBuffer }

export type ArtifactWorkerEnv = {
  STORAGE: unknown
  ASSETS: unknown
  REALTIME: unknown
  ARTIFACT: string
} & Record<string, unknown>

export type ArtifactWorkerCode = {
  compatibilityDate: string
  compatibilityFlags: string[]
  mainModule: string
  modules: Record<string, WorkerModule>
  env: ArtifactWorkerEnv
}

export type ArtifactWorkerStub = {
  getEntrypoint(): { fetch(request: Request): Promise<Response> }
}

export type ArtifactWorkerLoader = {
  get(id: string, getCode: () => Promise<ArtifactWorkerCode>): ArtifactWorkerStub
}

export type ArtifactRuntimeStubs = {
  storage(args: { subdomain: string }): unknown
  assets(args: { subdomain: string; version: number }): unknown
  realtime(args: { subdomain: string }): unknown
  room(args: { subdomain: string; room: string }): RoomStub | null
}

const moduleOf = async ({
  object,
  type,
}: {
  object: BucketObject
  type: WorkerModuleType
}): Promise<WorkerModule> => {
  if (type === 'wasm') return { wasm: await object.arrayBuffer() }
  const text = await object.text()
  if (type === 'json') return { json: JSON.parse(text) }
  if (type === 'cjs') return { cjs: text }
  if (type === 'js') return { js: text }
  return { text }
}

export async function workerCodeOf({
  bucket,
  subdomain,
  route,
  stubs,
  aiValues,
}: {
  bucket: ArtifactBucket
  subdomain: string
  route: RouteObject
  stubs: ArtifactRuntimeStubs
  aiValues: Readonly<Record<string, string>>
}): Promise<ArtifactWorkerCode> {
  const main = route.worker === null ? null : route.worker.main
  if (main === null) throw new Error(`artifact ${subdomain} has no worker.main`)
  const versionPrefix = routeVersionPrefixOf({ id: subdomain, version: route.version })
  const entries = await listAllKeys({
    bucket,
    prefix: `${versionPrefix}${WORKER_DIRECTORY}/`,
  })
  const modules: Record<string, WorkerModule> = {}
  for (const entry of entries) {
    const path = entry.key.slice(versionPrefix.length)
    const object = await bucket.get(entry.key)
    if (object === null) continue
    modules[path] = await moduleOf({ object, type: workerModuleTypeOf(path) })
  }
  return {
    compatibilityDate: HOST_COMPATIBILITY_DATE,
    compatibilityFlags: [...WORKER_COMPATIBILITY_FLAGS],
    mainModule: main,
    modules,
    env: {
      STORAGE: stubs.storage({ subdomain }),
      ASSETS: stubs.assets({ subdomain, version: route.version }),
      REALTIME: stubs.realtime({ subdomain }),
      ARTIFACT: subdomain,
      ...aiValues,
    },
  }
}

const unconfigured = (): Response =>
  new Response('artifact worker runtime is not configured', {
    status: 503,
    headers: {
      ...securityHeaders(),
      'Cache-Control': 'no-store',
      'Content-Type': 'text/plain; charset=utf-8',
    },
  })

export async function dispatchWorker({
  request,
  subdomain,
  route,
  bucket,
  loader,
  stubs,
  aiValues = {},
}: {
  request: Request
  subdomain: string
  route: RouteObject
  bucket: ArtifactBucket
  loader: ArtifactWorkerLoader | undefined
  stubs: ArtifactRuntimeStubs
  aiValues?: Readonly<Record<string, string>> | undefined
}): Promise<Response> {
  if (loader === undefined) return unconfigured()
  const envHash =
    route.ai === null ? undefined : artifactWorkerEnvHash({ names: route.ai.env, values: aiValues })
  const id = artifactWorkerIdOf({ subdomain, version: route.version, envHash })
  const worker = loader.get(id, () => workerCodeOf({ bucket, subdomain, route, stubs, aiValues }))
  const response = await worker.getEntrypoint().fetch(request)
  return injectStorageScript({ response, method: request.method })
}
