import type { ArtifactBucket } from '../route-object'
import type {
  ArtifactWorkerCode,
  ArtifactRuntimeStubs,
  ArtifactWorkerLoader,
} from '../worker-runtime'
import { fakeBucketOf, type FakeBucket } from './fake-bucket'

export const ID = 'k7f2m9qxabcd'
export const HOST = `${ID}.byatlas.site`
export const DOMAIN = 'byatlas.site'

export const VERSION = 3

export const HTML = '<!doctype html><head><title>dashboard</title></head><body>hi</body>'
export const BARE_HTML = '<!doctype html><title>dashboard</title>'
export const APP_JS = 'console.log("app")'
export const MISSING_HTML = '<!doctype html><head><title>not found</title></head>'
export const DOCS_HTML = '<!doctype html><head><title>docs</title></head>'
export const STYLE_CSS = 'body { margin: 0 }'
export const WORKER_JS = 'export default { fetch() { return new Response("ok") } }'
export const WORKER_HTML = '<!doctype html><head><title>worker</title></head>'

export type Fixture = { path: string; body: string; version: number }

export const fixtureOf = ({
  path,
  body,
  version = VERSION,
}: {
  path: string
  body: string
  version?: number
}): Fixture => ({ path, body, version })

const FIXTURES: Fixture[] = [
  fixtureOf({ path: 'index.html', body: HTML }),
  fixtureOf({ path: 'assets/app-1a2b3c4d.js', body: APP_JS }),
  fixtureOf({ path: 'docs/index.html', body: DOCS_HTML }),
  fixtureOf({ path: '404.html', body: MISSING_HTML }),
  fixtureOf({ path: 'style.css', body: STYLE_CSS }),
]

export type RouteOptions = {
  serve?: { spa: boolean; notFound?: string }
  version?: number
  runtime?: 'static' | 'worker'
  worker?: { main: string }
  ai?: { env: string[] }
}

export const routeOf = ({
  serve = { spa: false },
  version = VERSION,
  runtime = 'static',
  worker,
  ai,
}: RouteOptions = {}) => ({
  artifactId: 'art_1',
  subdomain: ID,
  name: 'Dashboard',
  version,
  serve,
  runtime,
  worker: worker ?? null,
  ai: ai ?? null,
})

export const routeBodyOf = (options: RouteOptions = {}): string => {
  const route = routeOf(options)
  return JSON.stringify({
    artifactId: route.artifactId,
    subdomain: route.subdomain,
    name: route.name,
    version: route.version,
    serve: route.serve,
    runtime: route.runtime,
    ...(route.worker === null ? {} : { worker: route.worker }),
    ...(route.ai === null ? {} : { ai: route.ai }),
  })
}

export const routeKey = `routes/${ID}.json`

export const keyOfVersion = ({ path, version }: { path: string; version: number }): string =>
  `artifacts/${ID}/_route/v${version}/${path}`

export const keyOf = (path: string): string => keyOfVersion({ path, version: VERSION })

export const filesOf = ({
  route,
  files = FIXTURES,
}: {
  route?: RouteOptions | null
  files?: Fixture[]
} = {}): Record<string, string> => ({
  ...(route === null ? {} : { [routeKey]: routeBodyOf(route) }),
  ...Object.fromEntries(
    files.map((fixture) => [
      keyOfVersion({ path: fixture.path, version: fixture.version }),
      fixture.body,
    ]),
  ),
})

export const bucketOf = (
  args: { route?: RouteOptions | null; files?: Fixture[] } = {},
): FakeBucket =>
  fakeBucketOf(
    filesOf({
      ...(args.route === undefined ? {} : { route: args.route }),
      ...(args.files === undefined ? {} : { files: args.files }),
    }),
  )

export type RequestOptions = {
  path?: string
  method?: string
  headers?: Record<string, string>
  body?: string
  host?: string
}

export const requestOf = ({
  path = '/',
  method = 'GET',
  headers,
  body,
  host,
}: RequestOptions = {}): Request => {
  const init: RequestInit = {
    method,
    ...(headers === undefined ? {} : { headers }),
    ...(body === undefined ? {} : { body }),
  }
  return host === undefined
    ? new Request(`https://${HOST}${path}`, init)
    : new Request(`http://localhost:3000${path}`, { ...init, headers: { host, ...headers } })
}

export type FakeStubs = ArtifactRuntimeStubs & {
  readonly storageArgs: { subdomain: string }[]
  readonly assetsArgs: { subdomain: string; version: number }[]
  readonly realtimeArgs: { subdomain: string }[]
  readonly roomArgs: { subdomain: string; room: string }[]
}

export type FakeRoom = { binding: string; key: string; fetch(request: Request): Promise<Response> }

export const fakeFetchOf = (args: {
  impl: (input: string | URL | Request, init?: RequestInit) => Promise<Response>
}): typeof fetch => Object.assign(args.impl, { preconnect: () => {} })

export const fakeRoomOf = ({ key, response }: { key: string; response?: Response }): FakeRoom => ({
  binding: 'room',
  key,
  fetch: async () => response ?? new Response(null, { status: 200 }),
})

export const stubsOf = (): FakeStubs => {
  const storageArgs: { subdomain: string }[] = []
  const assetsArgs: { subdomain: string; version: number }[] = []
  const realtimeArgs: { subdomain: string }[] = []
  const roomArgs: { subdomain: string; room: string }[] = []
  return {
    storageArgs,
    assetsArgs,
    realtimeArgs,
    roomArgs,
    storage: (args) => {
      storageArgs.push(args)
      return { binding: 'storage', subdomain: args.subdomain }
    },
    assets: (args) => {
      assetsArgs.push(args)
      return { binding: 'assets', subdomain: args.subdomain, version: args.version }
    },
    realtime: (args) => {
      realtimeArgs.push(args)
      return { binding: 'realtime', subdomain: args.subdomain }
    },
    room: (args) => {
      roomArgs.push(args)
      return fakeRoomOf({ key: `${args.subdomain}:${args.room}` })
    },
  }
}

export type FakeLoader = ArtifactWorkerLoader & {
  readonly ids: string[]
  readonly requests: Request[]
  code(): ArtifactWorkerCode | null
}

export const loaderOf = ({ response }: { response?: Response } = {}): FakeLoader => {
  const ids: string[] = []
  const requests: Request[] = []
  const state: { code: ArtifactWorkerCode | null } = { code: null }
  return {
    ids,
    requests,
    code: () => state.code,
    get(id, getCode) {
      ids.push(id)
      return {
        getEntrypoint: () => ({
          fetch: async (request: Request) => {
            requests.push(request)
            state.code = await getCode()
            return (
              response ??
              new Response(WORKER_HTML, {
                headers: { 'content-type': 'text/html; charset=utf-8' },
              })
            )
          },
        }),
      }
    },
  }
}

export type ServeOptions = RequestOptions & {
  route?: RouteOptions | null
  files?: Fixture[]
  bucket?: ArtifactBucket
  loader?: ArtifactWorkerLoader
  stubs?: ArtifactRuntimeStubs
}

export const envOf = ({
  bucket,
  loader,
}: {
  bucket: ArtifactBucket
  loader?: ArtifactWorkerLoader
}) => ({
  ARTIFACTS: bucket,
  ARTIFACT_DOMAIN: DOMAIN,
  ...(loader === undefined ? {} : { LOADER: loader }),
})

export const bucketFor = (options: ServeOptions = {}): ArtifactBucket =>
  options.bucket ??
  bucketOf({
    ...(options.route === undefined ? {} : { route: options.route }),
    ...(options.files === undefined ? {} : { files: options.files }),
  })

export const stubsFor = (options: ServeOptions): ArtifactRuntimeStubs => options.stubs ?? stubsOf()
