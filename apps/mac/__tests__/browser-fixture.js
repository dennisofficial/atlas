import { createBrowserControl } from '../browser-control.js'
import { RECT, registryWith } from './pane-fixture.js'

export const TAB_ONE = 'pane:s1:tab-1'
export const TAB_TWO = 'pane:s1:tab-2'

export const harness = ({ run, send, openTab, openAppearMs } = {}) => {
  const events = []
  const started = []
  const calls = []
  let control
  const { registry, at } = registryWith(undefined, {
    emit: (event) => control.paneEvent(event),
    onPresented: (id) => control.presented(id),
  })
  control = createBrowserControl({
    panes: registry,
    run:
      run ??
      (async (args) => {
        calls.push(args)
        return { ok: true, message: 'Done' }
      }),
    send: send ?? ((activity) => events.push(activity)),
    ...(openTab === undefined ? {} : { openTab }),
    ...(openAppearMs === undefined ? {} : { openAppearMs }),
  })
  registry.apply({ kind: 'show', id: TAB_ONE, url: 'https://a.example/one', rect: RECT })
  registry.apply({ kind: 'show', id: TAB_TWO, url: 'https://b.example/two', rect: RECT })
  registry.apply({ kind: 'show', id: TAB_ONE, url: 'https://a.example/one', rect: RECT })
  events.length = 0
  return {
    control,
    registry,
    at,
    events,
    calls,
    started,
    execute: (request) =>
      control.execute(request, { onStarted: (activity) => started.push(activity) }),
  }
}

export const click = (extra = {}) => ({
  sessionId: 's1',
  callId: 'c1',
  input: { action: 'click', tabId: 'tab-1', x: 10, y: 20, ...extra },
})

export const call = (callId, extra = {}) => ({ ...click(), callId, ...extra })

export const pending = () => {
  const seen = { signal: undefined }
  const run = ({ signal }) => {
    seen.signal = signal
    return new Promise((resolve) => {
      signal.addEventListener('abort', () => resolve({ ok: false, message: 'Aborted' }))
    })
  }
  return { run, seen }
}
