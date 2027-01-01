export const SECRET = 'sk_live_cookie_value_9f31'

export const cookie = (overrides = {}) => ({
  name: 'session',
  value: SECRET,
  domain: 'dashboard.stripe.com',
  path: '/',
  httpOnly: true,
  secure: true,
  sameSite: 'Lax',
  priority: 'Medium',
  sourceScheme: 'Secure',
  sourcePort: 443,
  ...overrides,
})

const storedKeyOf = ({ name, domain, path, partitionKey }) =>
  JSON.stringify([name, domain, path, partitionKey ?? null])

export const fakeCookieStore = (initial = [], { reject, drop, before, after } = {}) => {
  const held = new Map(initial.map((entry) => [storedKeyOf(entry), entry]))
  const pages = []
  const sent = []
  const write = (entry) => held.set(storedKeyOf(entry), entry)
  const erase = (entry) => held.delete(storedKeyOf(entry))

  const commands = {
    'Network.getAllCookies': () => ({
      cookies: [...held.values()].map((entry) => ({
        ...entry,
        size: entry.value.length,
        session: entry.expires === undefined,
        expires: entry.expires ?? -1,
      })),
    }),
    'Network.setCookies': ({ cookies }) => {
      if (reject?.(cookies) === true) throw new Error(`Invalid cookie fields ${cookies[0].value}`)
      for (const entry of cookies) {
        if (drop?.(entry) === true) continue
        write(entry)
      }
      return {}
    },
    'Network.deleteCookies': (target) => {
      erase(target)
      return {}
    },
  }

  const createCookiePage = ({ partition }) => {
    const page = { partition, attached: false, destroyed: false, url: undefined }
    page.loadURL = async (url) => {
      page.url = url
    }
    page.isDestroyed = () => page.destroyed
    page.close = () => {
      page.destroyed = true
    }
    page.debugger = {
      attach: () => {
        page.attached = true
      },
      detach: () => {
        page.attached = false
      },
      isAttached: () => page.attached,
      sendCommand: async (method, params) => {
        sent.push(method)
        await before?.({ method, write, erase })
        const answer = commands[method](params)
        await after?.({ method, write, erase })
        return answer
      },
    }
    pages.push(page)
    return page
  }

  const values = () => [...held.values()]

  return { createCookiePage, pages, values, sent, write }
}

export const fakeWindow = ({ visible = true, minimized = false } = {}) => ({
  isDestroyed: () => false,
  isVisible: () => visible,
  isMinimized: () => minimized,
})

export const fakeDialog = (response = 1) => {
  const asked = []
  const answers = []
  return {
    asked,
    answers,
    showMessageBox: (win, options) => {
      asked.push({ win, options })
      if (response !== null) return Promise.resolve({ response })
      return new Promise((resolve) => answers.push(resolve))
    },
  }
}

export const fakePanes = (tabs = []) => {
  const applied = []
  const entries = new Map(
    tabs.map(({ id, url, profileId = 'default' }) => [
      id,
      { id, profileId, pane: { view: { webContents: { getURL: () => url } } } },
    ]),
  )
  return {
    applied,
    ids: () => [...entries.keys()],
    has: (id) => entries.has(id),
    targetOf: ({ sessionId, tabId }) => {
      const entry = entries.get(`pane:${sessionId}:${tabId}`)
      return entry === undefined ? undefined : { entry }
    },
    apply: (command) => applied.push(command),
  }
}
