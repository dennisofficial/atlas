import { createApiClient } from '@dltech/atlas-api-router'
import { EProviderSignInFlow } from '@dltech/atlas-wire'
import { createBrowserReturnRoutes } from './browser-return-routes'
import { createProviderSignInRoutes } from './provider-sign-in-routes'
import { ENotifyDeviceKind } from '@dltech/atlas-notifications'
import type { MacClientFrame } from '@dltech/atlas-protocol/mac-link'

import type { IDesktopAppInfo } from './app-info'
import { resolveApiOrigin, resolveWebOrigin } from './api-origin'
import { createApnsRoutes } from './apns-routes'
import { createAuthService, type IAuthConfig } from './auth/auth-service'
import { createAuthHandler } from './auth/routes'
import { createDesktopRouter } from './desktop-routes'
import { createActivityRoutes } from './mac-link/activity-routes'
import { createMacLinkClient, type MacFrameSink } from './mac-link/client'
import { createDeviceId } from './mac-link/device-id'
import type { IPanePort } from './pane-routes'
import { defaultDesktopHome } from './desktop-home'
import { createHostHandler } from './router'
import { HOST_PORT_FILE, HOST_TLS_PORT_FILE, startOnStablePort } from './stable-port'
import { serveHttp2 } from './http2-server'
import { createSelfSignedCert } from './tls/self-signed'
import type { IDesktopUpdatesPort } from './update-routes'
import type { IDesktopWindowPort } from './window-routes'

export { resolveApiOrigin, resolveWebOrigin }

export interface ICreateDesktopHostOptions {
  appOrigin: string | (() => string)
  secret: string
  apiOrigin?: string
  auth?: Omit<IAuthConfig, 'home'> & { home?: string }
  openExternal?: (url: string) => unknown
  updates?: IDesktopUpdatesPort | undefined
  window?: IDesktopWindowPort
  app?: IDesktopAppInfo
  previewViews?: { clear: () => void }
  pane?: IPanePort | undefined
  macMcp?: (emit: (frame: MacClientFrame) => void) => MacFrameSink
  port?: number
  stablePortHome?: string
}

export interface IDesktopHost {
  url: string
  secureUrl: string
  port: number
  securePort: number
  certFingerprint: string
  stop: () => Promise<void>
}

export async function createDesktopHost({
  appOrigin,
  apiOrigin,
  port,
  stablePortHome,
  secret,
  auth,
  updates,
  window,
  app,
  previewViews,
  pane,
  macMcp,
  openExternal,
}: ICreateDesktopHostOptions): Promise<IDesktopHost> {
  const origin = apiOrigin ?? resolveApiOrigin(process.env)
  const appOriginOf = typeof appOrigin === 'function' ? appOrigin : () => appOrigin
  let boundPort = 0
  let selfHost = ''
  const authService = createAuthService({
    config: { ...auth, home: auth?.home ?? defaultDesktopHome() },
    apiOrigin: origin,
    webOrigin: auth?.webOrigin ?? resolveWebOrigin(process.env),
    port: () => boundPort,
  })
  const bearer = () => authService.token()
  const deviceId = createDeviceId({
    read: () => authService.deviceId(),
    write: (value) => authService.saveDeviceId(value),
  })
  const link = createMacLinkClient({
    apiOrigin: origin,
    token: bearer,
    deviceId,
    appVersion: () => app?.version ?? '0.0.0',
    ...(macMcp === undefined ? {} : { sink: macMcp }),
  })
  const apns = createApnsRoutes({
    signedIn: () => authService.status().state === 'signed-in',
    track: async (input) => {
      const authToken = authService.token()
      if (authToken === undefined) return
      await createApiClient({ baseUrl: origin, token: authToken }).notifications.track.mutate(input)
    },
    register: async ({ token }) => {
      const authToken = authService.token()
      if (authToken === undefined) return
      await createApiClient({
        baseUrl: origin,
        token: authToken,
      }).notifications.registerDevice.mutate({
        kind: ENotifyDeviceKind.ApnsMac,
        clientId: deviceId(),
        token,
        secret: null,
        label: 'Mac',
      })
    },
  })
  const providerApi = () => {
    const token = bearer()
    if (token === undefined) throw new Error('Sign in to Atlas first')
    return createApiClient({ baseUrl: origin, token }).providerSignIn
  }
  const providerSignIn = createProviderSignInRoutes({
    begin: async ({ provider, redirectUri }) => {
      const begun = await providerApi().begin.mutate({
        provider,
        flow: EProviderSignInFlow.Loopback,
        redirectUri,
      })
      if (begun.flow !== EProviderSignInFlow.Loopback)
        throw new Error('The API did not begin a loopback sign-in')
      return begun
    },
    complete: (input) => providerApi().complete.mutate(input),
    open: openExternal ?? auth?.openExternal ?? (() => false),
  })
  const browserReturn = createBrowserReturnRoutes({
    apiOrigin: origin,
    open: openExternal ?? auth?.openExternal ?? (() => false),
  })
  const syncLink = (): void => {
    if (authService.status().state === 'signed-in') link.start()
    else {
      link.stop()
      providerSignIn.stop()
    }
    void apns.sync()
  }
  authService.onChange(syncLink)
  syncLink()
  const desktopRouter = createDesktopRouter({
    updates,
    window,
    app,
    pane,
    auth: createAuthHandler({ auth: authService }),
    apns: apns.handler,
    providerSignIn: providerSignIn.handler,
    browserReturn: browserReturn.handler,
    activity: createActivityRoutes({ report: (report) => link.activity(report) }),
  })

  const handle = createHostHandler({
    auth: authService,
    desktop: desktopRouter,
    apiOrigin: origin,
    secret,
    bearer,
    appOrigin: appOriginOf,
    previewViews,
  })
  const serveOn = (bindPort: number) => {
    const started = Bun.serve({
      hostname: '127.0.0.1',
      port: bindPort,
      idleTimeout: 0,
      fetch: (request: Request): Promise<Response> => handle({ request, selfHost }),
    })
    boundPort = started.port as number
    selfHost = `127.0.0.1:${boundPort}`
    return { server: started, port: boundPort }
  }
  const { server } =
    stablePortHome === undefined
      ? serveOn(port ?? 0)
      : await startOnStablePort({ home: stablePortHome, file: HOST_PORT_FILE, start: serveOn })

  const tls = createSelfSignedCert({ now: Date.now() })
  let secureSelfHost = ''
  const serveSecure = (bindPort: number) =>
    serveHttp2({
      hostname: '127.0.0.1',
      port: bindPort,
      tls: { cert: tls.certPem, key: tls.keyPem },
      fetch: (request: Request) => handle({ request, selfHost: secureSelfHost }),
    })
  const secure =
    stablePortHome === undefined
      ? await serveSecure(0)
      : await startOnStablePort({
          home: stablePortHome,
          file: HOST_TLS_PORT_FILE,
          start: serveSecure,
        })
  secureSelfHost = `127.0.0.1:${secure.port}`

  return {
    url: `http://${selfHost}`,
    secureUrl: `https://${secureSelfHost}`,
    port: boundPort,
    securePort: secure.port,
    certFingerprint: tls.fingerprint,
    stop: async () => {
      link.stop()
      providerSignIn.stop()
      browserReturn.stop()
      await Promise.all([server.stop(true), secure.stop()])
    },
  }
}
