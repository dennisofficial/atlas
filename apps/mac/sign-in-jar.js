import { unlessAborted } from './sign-in-abort.js'

const DEVTOOLS_PROTOCOL = '1.3'

const partitionOf = ({ topLevelSite, hasCrossSiteAncestor }) => ({
  topLevelSite,
  hasCrossSiteAncestor,
})

const paramOf = (cookie) => ({
  name: cookie.name,
  value: cookie.value,
  domain: cookie.domain,
  path: cookie.path,
  ...(cookie.session || !(cookie.expires > 0) ? {} : { expires: cookie.expires }),
  httpOnly: cookie.httpOnly,
  secure: cookie.secure,
  ...(cookie.sameSite === undefined ? {} : { sameSite: cookie.sameSite }),
  priority: cookie.priority,
  sourceScheme: cookie.sourceScheme,
  sourcePort: cookie.sourcePort,
  ...(cookie.partitionKey === undefined ? {} : { partitionKey: partitionOf(cookie.partitionKey) }),
})

export async function openCookieJar({
  createCookiePage,
  partition,
  signal = new AbortController().signal,
}) {
  const page = createCookiePage({ partition })
  const close = () => {
    try {
      if (page.isDestroyed()) return
      if (page.debugger.isAttached()) page.debugger.detach()
      page.close()
    } catch {
      return
    }
  }
  try {
    await unlessAborted({ signal, work: () => page.loadURL('about:blank') })
    page.debugger.attach(DEVTOOLS_PROTOCOL)
  } catch (error) {
    close()
    throw error
  }
  const send = (method, params) => page.debugger.sendCommand(method, params)
  return {
    list: async () => {
      const { cookies } = await send('Network.getAllCookies')
      return cookies.filter((cookie) => cookie.partitionKeyOpaque !== true).map(paramOf)
    },
    set: async (cookies) => {
      await send('Network.setCookies', { cookies })
    },
    remove: async ({ name, domain, path, partitionKey }) => {
      await send('Network.deleteCookies', {
        name,
        domain,
        path,
        ...(partitionKey === undefined ? {} : { partitionKey }),
      })
    },
    close,
  }
}
