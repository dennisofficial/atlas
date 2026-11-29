import { describe, expect, it } from 'bun:test'
import { Tooltip } from '../tooltip'

describe('Tooltip', () => {
  it('closes when the pointer leaves the trigger, even onto the popup', () => {
    expect(Tooltip({}).props.disableHoverablePopup).toBe(true)
  })

  it('lets a caller keep the popup hoverable', () => {
    expect(Tooltip({ disableHoverablePopup: false }).props.disableHoverablePopup).toBe(false)
  })
})
