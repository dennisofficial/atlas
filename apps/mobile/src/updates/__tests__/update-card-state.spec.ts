import { describe, expect, it } from 'bun:test'

import {
  CARD_EDGE_GAP,
  canCheckInBackground,
  EUpdateCardAction,
  EUpdateCardKind,
  isReturnToForeground,
  updateCardFrameOf,
  updateCardOf,
} from '../update-card-state'

const idle = {
  enabled: true,
  dismissed: null,
  updateId: 'update-a',
  isUpdateAvailable: false,
  isUpdatePending: false,
  isDownloading: false,
  nativeUpdate: false,
}

describe('updateCardOf', () => {
  it('shows nothing without an update', () => {
    expect(updateCardOf(idle)).toBeNull()
  })

  it('shows nothing when updates are disabled or this offer was dismissed', () => {
    expect(updateCardOf({ ...idle, enabled: false, isUpdatePending: true })).toBeNull()
    const dismissed = { kind: EUpdateCardKind.Downloadable, updateId: 'update-a' }
    expect(updateCardOf({ ...idle, dismissed, isUpdateAvailable: true })).toBeNull()
  })

  it('offers a newer update again after the previous one was dismissed', () => {
    const dismissed = { kind: EUpdateCardKind.Ready, updateId: 'update-a' }
    const model = updateCardOf({
      ...idle,
      dismissed,
      updateId: 'update-b',
      isUpdatePending: true,
    })
    expect(model?.kind).toBe(EUpdateCardKind.Ready)
  })

  it('asks to restart once a dismissed download is ready', () => {
    const dismissed = { kind: EUpdateCardKind.Downloadable, updateId: 'update-a' }
    const model = updateCardOf({ ...idle, dismissed, isUpdatePending: true })
    expect(model?.kind).toBe(EUpdateCardKind.Ready)
  })

  it('prefers the ready state over a download still reported by the hook', () => {
    const model = updateCardOf({
      ...idle,
      isUpdateAvailable: true,
      isUpdatePending: true,
      isDownloading: true,
    })
    expect(model?.kind).toBe(EUpdateCardKind.Ready)
    expect(model?.action).toBe(EUpdateCardAction.Restart)
    expect(model?.actionLabel).toBe('Restart')
    expect(model?.dismissible).toBe(true)
  })

  it('reports an in-flight download without an action', () => {
    const model = updateCardOf({ ...idle, isUpdateAvailable: true, isDownloading: true })
    expect(model?.kind).toBe(EUpdateCardKind.Downloading)
    expect(model?.action).toBeNull()
    expect(model?.actionLabel).toBeNull()
    expect(model?.dismissible).toBe(false)
  })

  it('offers a download when the update is available but not downloaded', () => {
    const model = updateCardOf({ ...idle, isUpdateAvailable: true })
    expect(model?.kind).toBe(EUpdateCardKind.Downloadable)
    expect(model?.action).toBe(EUpdateCardAction.Download)
    expect(model?.actionLabel).toBe('Download')
    expect(model?.dismissible).toBe(true)
  })
})

describe('updateCardOf with a newer TestFlight build', () => {
  it('offers TestFlight with its action', () => {
    const model = updateCardOf({ ...idle, updateId: '45', nativeUpdate: true })
    expect(model?.kind).toBe(EUpdateCardKind.Store)
    expect(model?.action).toBe(EUpdateCardAction.OpenTestflight)
    expect(model?.actionLabel).toBe('Update in TestFlight')
    expect(model?.dismissible).toBe(true)
  })

  it('ranks below a ready or downloading update and above a downloadable one', () => {
    const both = { ...idle, nativeUpdate: true }
    expect(updateCardOf({ ...both, isUpdatePending: true })?.kind).toBe(EUpdateCardKind.Ready)
    expect(updateCardOf({ ...both, isDownloading: true })?.kind).toBe(EUpdateCardKind.Downloading)
    expect(updateCardOf({ ...both, isUpdateAvailable: true })?.kind).toBe(EUpdateCardKind.Store)
  })

  it('stays dismissed for that build and returns for a newer one', () => {
    const dismissed = { kind: EUpdateCardKind.Store, updateId: '45' }
    const store = { ...idle, dismissed, nativeUpdate: true }
    expect(updateCardOf({ ...store, updateId: '45' })).toBeNull()
    expect(updateCardOf({ ...store, updateId: '46' })?.kind).toBe(EUpdateCardKind.Store)
  })
})

describe('isReturnToForeground', () => {
  it('is true only when the app comes back from the background', () => {
    expect(isReturnToForeground({ previous: 'background', next: 'active' })).toBe(true)
    expect(isReturnToForeground({ previous: 'inactive', next: 'active' })).toBe(false)
    expect(isReturnToForeground({ previous: 'active', next: 'background' })).toBe(false)
  })
})

describe('canCheckInBackground', () => {
  it('keeps checking while a downloaded update waits for a restart', () => {
    expect(canCheckInBackground({ isChecking: false, isDownloading: false })).toBe(true)
  })

  it('waits for a check or a download already in flight', () => {
    expect(canCheckInBackground({ isChecking: true, isDownloading: false })).toBe(false)
    expect(canCheckInBackground({ isChecking: false, isDownloading: true })).toBe(false)
  })
})

describe('updateCardFrameOf', () => {
  it('keeps the card clear of the right system column on iPhone Duo', () => {
    expect(
      updateCardFrameOf({ insets: { top: 0, right: 80, bottom: 21, left: 0 }, below: 56 }),
    ).toEqual({ top: 56, left: CARD_EDGE_GAP, right: 80 + CARD_EDGE_GAP })
  })

  it('sits below the status bar and the header on a plain iPhone', () => {
    expect(
      updateCardFrameOf({ insets: { top: 54, right: 0, bottom: 34, left: 0 }, below: 56 }),
    ).toEqual({ top: 54 + 56, left: CARD_EDGE_GAP, right: CARD_EDGE_GAP })
  })
})
