import { describe, expect, test } from 'bun:test'

import { runBrowserAction } from '../browser-action.js'
import { fakeContents } from './browser-action-fixture.js'
import { lastStateOf, registryWith, RECT } from './pane-fixture.js'

const VIDEO = 'https://example.com/video.mp4#t=12.2,42.9'
const STOPPED = `ERR_FAILED (-2) loading '${VIDEO}'`

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

const stoppedWithoutFinish = () =>
  Promise.reject(Object.assign(new Error(STOPPED), { code: 'ERR_FAILED', errno: -2 }))

const startWith = ({ commits }) => {
  const events = []
  const page = { commits }
  const { registry } = registryWith(undefined, {
    emit: (event) => events.push(event),
    decorate: (state) => {
      const load = () => {
        if (page.commits) {
          state.url = VIDEO
          state.handlers['did-navigate']({}, VIDEO)
        }
        state.handlers['did-stop-loading']()
        return stoppedWithoutFinish()
      }
      state.contents.loadURL = load
      state.contents.navigationHistory.restore = load
    },
  })
  return { registry, events, page }
}

const quietly = async (run) => {
  const original = console.error
  console.error = () => undefined
  try {
    await run()
  } finally {
    console.error = original
  }
}

describe('a pane whose page stops loading without a finish event', () => {
  const show = { kind: 'show', id: 'a', url: VIDEO, rect: RECT }
  const history = { entries: [VIDEO], index: 0 }

  test('shows a video that committed', async () => {
    const { registry, events } = startWith({ commits: true })
    registry.apply(show)
    await flush()
    expect(lastStateOf(events, 'a')).toMatchObject({ url: VIDEO, loading: false, error: null })
  })

  test('shows a restored video that committed', async () => {
    const { registry, events } = startWith({ commits: true })
    registry.apply({ ...show, history })
    await flush()
    expect(lastStateOf(events, 'a')).toMatchObject({ url: VIDEO, loading: false, error: null })
  })

  test('reports a destination that never committed', async () => {
    await quietly(async () => {
      const { registry, events } = startWith({ commits: false })
      registry.apply(show)
      await flush()
      expect(lastStateOf(events, 'a')).toMatchObject({ loading: false, error: STOPPED })
    })
  })

  test('reports a later destination that never committed after a video did', async () => {
    await quietly(async () => {
      const { registry, events, page } = startWith({ commits: true })
      registry.apply(show)
      await flush()
      page.commits = false
      registry.apply({ kind: 'navigate', id: 'a', url: 'https://example.com/other' })
      await flush()
      expect(lastStateOf(events, 'a')).toMatchObject({ loading: false, error: STOPPED })
    })
  })
})

describe('the agent navigating to a page that stops loading without a finish event', () => {
  const navigate = ({ commits }) => {
    const { contents, state } = fakeContents()
    contents.loadURL = (url) => {
      if (commits) {
        state.url = url
        for (const handler of state.handlers['did-navigate'] ?? []) handler({}, url)
      }
      return stoppedWithoutFinish()
    }
    return runBrowserAction({
      webContents: contents,
      input: { action: 'navigate', url: VIDEO },
    }).then((result) => ({ result, state }))
  }

  test('lands on a video that committed and leaves no listener behind', async () => {
    const { result, state } = await navigate({ commits: true })
    expect(result.ok).toBe(true)
    expect(state.handlers['did-navigate']).toEqual([])
  })

  test('fails for a destination that never committed', async () => {
    const { result } = await navigate({ commits: false })
    expect(result).toEqual({ ok: false, message: 'The page could not be loaded' })
  })
})
