import { describe, expect, it } from 'bun:test'

import {
  AWAY_GAP_MS,
  COMMAND_INPUT_WINDOW_MS,
  createOperatorActivity,
  FOCUS_IDLE_SECONDS,
  OPERATOR_ACTIVITY_PATH,
} from '../operator-activity.js'
import { FakeView, fakeWindow } from './window-layer-fixture.js'

const setup = ({ attached = true, fetchFn } = {}) => {
  const sent = []
  const state = { clock: 100_000, idle: 0 }
  const activity = createOperatorActivity({
    secret: 'secret-1',
    powerMonitor: { getSystemIdleTime: () => state.idle },
    now: () => state.clock,
    fetchFn:
      fetchFn ??
      (async (url, init) => {
        sent.push({ url, init })
        return { ok: true }
      }),
  })
  if (attached) activity.attach('http://127.0.0.1:5000/desktop/session')
  return {
    activity,
    sent,
    state,
    passes: (ms) => {
      state.clock += ms
    },
    bodies: () => sent.map((call) => JSON.parse(call.init.body)),
  }
}

const PANE = 'pane:s1:tab-1'

describe('reporting where the operator uses Atlas', () => {
  it('posts to its own host with the desktop secret', () => {
    const { activity, sent } = setup()

    activity.input({})

    expect(sent[0].url).toBe(`http://127.0.0.1:5000${OPERATOR_ACTIVITY_PATH}`)
    expect(sent[0].init.method).toBe('POST')
    expect(sent[0].init.headers.cookie).toBe('atlas_desktop=secret-1')
  })

  it('reports the first input and stays silent while the operator keeps working', () => {
    const { activity, passes, bodies } = setup()

    activity.input({})
    passes(1_000)
    activity.input({})
    passes(AWAY_GAP_MS)
    activity.input({})

    expect(bodies()).toEqual([{}])
  })

  it('reports again when the operator comes back', () => {
    const { activity, passes, bodies } = setup()

    activity.input({})
    passes(AWAY_GAP_MS + 1)
    activity.input({})
    activity.blurred()
    activity.input({})

    expect(bodies()).toEqual([{}, {}, {}])
  })

  it('names the session whose Browser pane the operator acts in', () => {
    const { activity, passes, bodies } = setup()

    activity.input({})
    activity.input({ paneId: PANE })
    passes(1_000)
    activity.input({ paneId: PANE })
    activity.input({ paneId: 'pane:s2:tab-1' })

    expect(bodies()).toEqual([{}, { sessionId: 's1' }, { sessionId: 's2' }])
  })

  it('counts a window focus only when somebody touched this Mac just now', () => {
    const { activity, state, bodies } = setup()

    state.idle = FOCUS_IDLE_SECONDS + 1
    activity.focused()
    expect(bodies()).toEqual([])

    state.idle = 0
    activity.focused()
    expect(bodies()).toEqual([{}])
  })

  it('counts a pressed Browser pane command only right after real input', () => {
    const { activity, passes, bodies } = setup()
    const reload = { kind: 'reload', id: PANE, byOperator: true }

    activity.command(reload)
    expect(bodies()).toEqual([])

    activity.input({})
    passes(COMMAND_INPUT_WINDOW_MS + 1)
    activity.command(reload)
    expect(bodies()).toEqual([{}])

    activity.input({})
    activity.command({ kind: 'setRect', id: PANE, byOperator: true })
    activity.command({ kind: 'close', id: PANE, byOperator: true })
    activity.command(reload)
    expect(bodies()).toEqual([{}, { sessionId: 's1' }])
  })

  it('ignores what the app sends on its own while the operator types elsewhere', () => {
    const { activity, bodies } = setup()

    activity.input({})
    activity.command({ kind: 'show', id: PANE })
    activity.command({ kind: 'navigate', id: PANE })
    activity.command({ kind: 'reload', id: PANE })
    activity.command({ kind: 'stopFind', id: PANE, byOperator: true })

    expect(bodies()).toEqual([{}])
  })

  it.each(['back', 'forward', 'reload', 'reloadIgnoringCache', 'stop', 'focus', 'find', 'zoom'])(
    'counts a pressed %s',
    (kind) => {
      const { activity, bodies } = setup()

      activity.input({})
      activity.command({ kind, id: PANE, byOperator: true })

      expect(bodies()).toEqual([{}, { sessionId: 's1' }])
    },
  )

  it('follows the focus and blur of a window', () => {
    const { activity, bodies } = setup()
    const { win } = fakeWindow()
    win.contentView.addChildView(new FakeView())

    activity.watch(win)
    win.emit('focus')
    win.emit('blur')
    win.emit('focus')

    expect(bodies()).toEqual([{}, {}])
  })

  it('says nothing before the host is up, and survives a host that is gone', () => {
    const early = setup({ attached: false })
    early.activity.input({})
    expect(early.sent).toEqual([])

    const gone = setup({ fetchFn: () => Promise.reject(new Error('refused')) })
    expect(() => gone.activity.input({})).not.toThrow()
  })
})
