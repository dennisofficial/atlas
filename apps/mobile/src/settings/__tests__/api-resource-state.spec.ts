import { describe, expect, it } from 'bun:test'

import {
  apiResourceReducer,
  EResourceAction,
  EResourceState,
  initialApiResourceState,
  shownResourceStateOf,
} from '../api-resource-state'

describe('apiResourceReducer', () => {
  it('starts loading with no data', () => {
    expect(initialApiResourceState<string>()).toEqual({ state: EResourceState.Loading, data: null })
  })

  it('keeps the loaded data while it reloads', () => {
    const ready = apiResourceReducer(initialApiResourceState<string>(), {
      type: EResourceAction.Loaded,
      data: 'first',
    })
    expect(ready).toEqual({ state: EResourceState.Ready, data: 'first' })
    expect(apiResourceReducer(ready, { type: EResourceAction.Started })).toEqual({
      state: EResourceState.Loading,
      data: 'first',
    })
  })

  it('keeps the last data on a failure', () => {
    const ready = apiResourceReducer(initialApiResourceState<string>(), {
      type: EResourceAction.Loaded,
      data: 'first',
    })
    expect(apiResourceReducer(ready, { type: EResourceAction.Failed })).toEqual({
      state: EResourceState.Failed,
      data: 'first',
    })
  })

  it('shows a reload over loaded data as ready, so the list does not jump', () => {
    expect(shownResourceStateOf({ state: EResourceState.Loading, loaded: true })).toBe(
      EResourceState.Ready,
    )
  })

  it('shows the first load and a failure as they are', () => {
    expect(shownResourceStateOf({ state: EResourceState.Loading, loaded: false })).toBe(
      EResourceState.Loading,
    )
    expect(shownResourceStateOf({ state: EResourceState.Failed, loaded: true })).toBe(
      EResourceState.Failed,
    )
  })

  it('replaces the data on a later load', () => {
    const ready = apiResourceReducer(initialApiResourceState<string>(), {
      type: EResourceAction.Loaded,
      data: 'first',
    })
    expect(apiResourceReducer(ready, { type: EResourceAction.Loaded, data: 'second' })).toEqual({
      state: EResourceState.Ready,
      data: 'second',
    })
  })
})
