import type { SessionBrowserApi } from '@dltech/atlas-client/browser'

const origin = (): string => {
  const params = new URLSearchParams(window.location.search)
  return params.get('origin') ?? 'http://127.0.0.1:9'
}

const seed = () => ({
  state: {
    tabs: [
      {
        id: 'tab-1',
        history: [`${origin()}/a`],
        index: 0,
        viewport: { kind: 'full' as const },
      },
    ],
    activeId: 'tab-1',
    nextId: 2,
  },
  updatedAt: new Date(0).toISOString(),
})

let stored: ReturnType<typeof seed> | null = seed()
let saves = 0

export const sessionBrowserFixture = {
  saved: () => saves,
  state: () => stored,
}

export const sessionBrowserApi: SessionBrowserApi = {
  get: async () => stored,
  put: async ({ state }) => {
    saves += 1
    stored = { state, updatedAt: new Date().toISOString() }
    window.dispatchEvent(new CustomEvent('atlas-fixture-browser-saved'))
    return stored
  },
}

Reflect.set(window, 'sessionBrowserFixture', sessionBrowserFixture)
