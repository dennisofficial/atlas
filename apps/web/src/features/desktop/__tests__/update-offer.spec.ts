import { describe, expect, it } from 'bun:test'

import { isOfferDismissed } from '../update-offer'
import { EDesktopUpdateKind } from '../use-desktop-update'

const app = (id: string | undefined) => ({ kind: EDesktopUpdateKind.App, id })
const ui = (id: string | undefined) => ({ kind: EDesktopUpdateKind.Interface, id })

describe('isOfferDismissed', () => {
  it('is false when nothing was dismissed', () => {
    expect(isOfferDismissed({ dismissed: null, offer: app('1.2.3') })).toBe(false)
  })

  it('hides the offer that was dismissed', () => {
    expect(isOfferDismissed({ dismissed: app('1.2.3'), offer: app('1.2.3') })).toBe(true)
  })

  it('shows a newer app build again', () => {
    expect(isOfferDismissed({ dismissed: app('1.2.3'), offer: app('1.2.4') })).toBe(false)
  })

  it('shows a newer interface payload again', () => {
    expect(isOfferDismissed({ dismissed: ui('abc'), offer: ui('def') })).toBe(false)
  })

  it('shows an app build that arrives after a dismissed interface payload', () => {
    expect(isOfferDismissed({ dismissed: ui('abc'), offer: app('1.2.4') })).toBe(false)
  })
})
