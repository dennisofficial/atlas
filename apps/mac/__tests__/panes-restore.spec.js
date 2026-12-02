import { describe, expect, test } from 'bun:test'

import { lastStateOf, registryWith, RECT, URL_A, URL_B } from './pane-fixture.js'

const HISTORY = { entries: [URL_A, URL_B], index: 1 }

const flush = async () => {
  await Promise.resolve()
  await Promise.resolve()
}

describe('createPaneRegistry restores the history a tab was saved with', () => {
  test('restores a saved history on the new page instead of reloading the address', () => {
    const { registry, at } = registryWith()
    registry.apply({ kind: 'show', id: 'a', url: URL_B, rect: RECT, history: HISTORY })
    expect(at('a').restored).toEqual([{ entries: [URL_A, URL_B], index: 1 }])
    expect(at('a').loads).toEqual([])
  })

  test('never restores over a page it already holds', () => {
    const { registry, at } = registryWith()
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT, history: HISTORY })
    expect(at('a').restored).toEqual([])
    expect(at('a').loads).toEqual([URL_A])
  })

  test('reports a restore that throws instead of throwing at the caller', () => {
    const events = []
    const { registry } = registryWith(undefined, {
      emit: (event) => events.push(event),
      decorate: (state) => {
        state.restoreError = 'restore failed'
      },
    })
    expect(() =>
      registry.apply({ kind: 'show', id: 'a', url: URL_B, rect: RECT, history: HISTORY }),
    ).not.toThrow()
    expect(lastStateOf(events, 'a')).toMatchObject({ loading: false, error: 'restore failed' })
  })

  test('reports a restore promise that rejects instead of leaving the spinner', async () => {
    const events = []
    const { registry } = registryWith(undefined, {
      emit: (event) => events.push(event),
      decorate: (state) => {
        state.restoreReject = 'history is gone'
      },
    })
    registry.apply({ kind: 'show', id: 'a', url: URL_B, rect: RECT, history: HISTORY })
    await flush()
    expect(lastStateOf(events, 'a')).toMatchObject({ loading: false, error: 'history is gone' })
  })

  test('retries the destination it meant to restore after the restore failed', async () => {
    const events = []
    const { registry, at } = registryWith(undefined, {
      emit: (event) => events.push(event),
      decorate: (state) => {
        state.restoreReject = 'history is gone'
      },
    })
    registry.apply({ kind: 'show', id: 'a', url: URL_B, rect: RECT, history: HISTORY })
    await flush()
    registry.apply({ kind: 'reload', id: 'a' })
    expect(at('a').loads).toEqual([URL_B])
    expect(lastStateOf(events, 'a')).toMatchObject({ loading: true, error: null })
  })

  test('ignores a restore that rejects after its tab is gone', async () => {
    const events = []
    const { registry } = registryWith(undefined, {
      emit: (event) => events.push(event),
      decorate: (state) => {
        state.restoreReject = 'history is gone'
      },
    })
    registry.apply({ kind: 'show', id: 'a', url: URL_B, rect: RECT, history: HISTORY })
    registry.apply({ kind: 'close', id: 'a' })
    events.length = 0
    await flush()
    expect(lastStateOf(events, 'a')).toBeUndefined()
  })
})

describe('createPaneRegistry retries the page that failed', () => {
  test('loads the destination again after a network load of it failed', async () => {
    const { registry, at } = registryWith(undefined, {
      decorate: (state) => {
        state.rejectUrls = [URL_B]
      },
    })
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    registry.apply({ kind: 'navigate', id: 'a', url: URL_B })
    await flush()
    registry.apply({ kind: 'reload', id: 'a' })
    expect(at('a').loads).toEqual([URL_A, URL_B, URL_B])
  })

  test('loads the destination again after the engine answered it failed', () => {
    const { registry, at } = registryWith()
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    at('a').handlers['did-fail-load']({}, -105, 'ERR_NAME_NOT_RESOLVED', URL_B, true)
    registry.apply({ kind: 'reload', id: 'a' })
    expect(at('a').loads).toEqual([URL_A, URL_B])
  })

  test('reloads in place when the engine holds the page it was asked for', () => {
    const { registry, at } = registryWith()
    registry.apply({ kind: 'show', id: 'a', url: URL_A, rect: RECT })
    at('a').handlers['did-fail-load']({}, -105, 'ERR_NAME_NOT_RESOLVED', URL_A, true)
    registry.apply({ kind: 'reload', id: 'a' })
    expect(at('a').history).toEqual(['reload'])
    expect(at('a').loads).toEqual([URL_A])
  })
})
